/**
 * Wallet ownership verification with ADR-036 off-chain signatures (the format behind Keplr's and
 * Leap's `signArbitrary`). The server issues a single-use, expiring, origin- and chain-bound nonce,
 * rebuilds the exact sign document, verifies the secp256k1 signature, and checks that the public
 * key derives the claimed `allo1…` address. No transaction is sent and no funds move.
 */
import { and, eq, gt, isNull } from "drizzle-orm";
import { encodeSecp256k1Pubkey, pubkeyToAddress, serializeSignDoc, type StdSignDoc } from "@cosmjs/amino";
import { Secp256k1, Secp256k1Signature, sha256 } from "@cosmjs/crypto";
import { fromBase64, toBase64, toUtf8 } from "@cosmjs/encoding";
import type { WalletProvider } from "@allora-global/shared/domain";
import type { WalletChallengeDto, WalletLinkDto, WalletProof } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import { walletChallenges, walletLinks } from "../platform/db/schema";
import { errors } from "../platform/errors";
import { randomToken, uuidv7 } from "../platform/ids";
import { MINUTE } from "../platform/clock";
import { recordActivity } from "../application/activity";

export const BECH32_PREFIX = "allo";
const CHALLENGE_TTL_MS = 5 * MINUTE;

/** The ADR-036 StdSignDoc wrapping arbitrary data for `signer`. */
export function adr36SignDoc(signer: string, data: string): StdSignDoc {
  return {
    chain_id: "",
    account_number: "0",
    sequence: "0",
    fee: { gas: "0", amount: [] },
    msgs: [{ type: "sign/MsgSignData", value: { signer, data: toBase64(toUtf8(data)) } }],
    memo: "",
  };
}

export function addressFromPubKey(pubKeyBase64: string): string {
  return pubkeyToAddress(encodeSecp256k1Pubkey(fromBase64(pubKeyBase64)), BECH32_PREFIX);
}

/** Verify an ADR-036 signature; returns false (never throws) for malformed input. */
export async function verifyAdr36(proof: { address: string; pubKey: string; signature: string }, data: string): Promise<boolean> {
  try {
    const pubkey = fromBase64(proof.pubKey);
    if (pubkey.length !== 33) return false;
    if (addressFromPubKey(proof.pubKey) !== proof.address) return false;
    const signature = fromBase64(proof.signature);
    if (signature.length !== 64) return false;
    const digest = sha256(serializeSignDoc(adr36SignDoc(proof.address, data)));
    return await Secp256k1.verifySignature(Secp256k1Signature.fromFixedLength(signature), digest, pubkey);
  } catch {
    return false;
  }
}

export function challengeMessage(args: { address: string; userId: string; chainId: string; nonce: string; issuedAt: Date; expiresAt: Date; origin: string }): string {
  return [
    "Allora Global wants you to verify ownership of this Allora address.",
    "This signature does not send a transaction or move funds.",
    "",
    `Address: ${args.address}`,
    `Account: ${args.userId}`,
    `Chain: ${args.chainId}`,
    `Origin: ${args.origin}`,
    `Nonce: ${args.nonce}`,
    `Issued: ${args.issuedAt.toISOString()}`,
    `Expires: ${args.expiresAt.toISOString()}`,
  ].join("\n");
}

export async function createChallenge(
  db: DbExecutor,
  args: { userId: string; address: string; provider: WalletProvider; chainId: string; origin: string; devWalletEnabled: boolean; now: Date },
): Promise<WalletChallengeDto> {
  if (args.provider === "dev" && !args.devWalletEnabled) throw errors.featureDisabled("The development wallet");
  const nonce = randomToken(16);
  const expiresAt = new Date(args.now.getTime() + CHALLENGE_TTL_MS);
  const message = challengeMessage({ ...args, nonce, issuedAt: args.now, expiresAt });
  const id = uuidv7(args.now.getTime());
  await db.insert(walletChallenges).values({
    id,
    userId: args.userId,
    address: args.address,
    provider: args.provider,
    chainId: args.chainId,
    nonce,
    message,
    issuedAt: args.now,
    expiresAt,
  });
  return { challengeId: id, chainId: args.chainId, message, expiresAt: expiresAt.toISOString() };
}

export function toWalletLinkDto(row: typeof walletLinks.$inferSelect): WalletLinkDto {
  return { id: row.id, address: row.address, provider: row.provider, chainId: row.chainId, verifiedAt: row.verifiedAt.toISOString() };
}

/** Consume a challenge exactly once and link the wallet; replays and expired challenges are rejected. */
export async function verifyChallenge(
  db: DbExecutor,
  args: { userId: string; challengeId: string; pubKey: string; signature: string; now: Date },
): Promise<WalletLinkDto> {
  const [challenge] = await db
    .select()
    .from(walletChallenges)
    .where(and(eq(walletChallenges.id, args.challengeId), eq(walletChallenges.userId, args.userId)))
    .limit(1);
  if (!challenge) throw errors.notFound("Wallet challenge");
  if (challenge.consumedAt) throw errors.conflict("CHALLENGE_USED", "This challenge was already used; request a new one");
  if (challenge.expiresAt.getTime() <= args.now.getTime()) throw errors.conflict("CHALLENGE_EXPIRED", "The challenge expired; request a new one");

  const valid = await verifyAdr36({ address: challenge.address, pubKey: args.pubKey, signature: args.signature }, challenge.message);
  if (!valid) throw errors.unprocessable("INVALID_SIGNATURE", "The signature does not match this address and challenge");

  const consumed = await db
    .update(walletChallenges)
    .set({ consumedAt: args.now })
    .where(and(eq(walletChallenges.id, challenge.id), isNull(walletChallenges.consumedAt), gt(walletChallenges.expiresAt, args.now)))
    .returning({ id: walletChallenges.id });
  if (consumed.length === 0) throw errors.conflict("CHALLENGE_USED", "This challenge was already used; request a new one");

  const [holder] = await db
    .select({ userId: walletLinks.userId })
    .from(walletLinks)
    .where(and(eq(walletLinks.address, challenge.address), isNull(walletLinks.revokedAt)))
    .limit(1);
  if (holder && holder.userId !== args.userId) throw errors.conflict("WALLET_IN_USE", "This address is linked to another account");

  await db
    .update(walletLinks)
    .set({ revokedAt: args.now })
    .where(and(eq(walletLinks.userId, args.userId), isNull(walletLinks.revokedAt)));
  const [link] = await db
    .insert(walletLinks)
    .values({
      id: uuidv7(args.now.getTime()),
      userId: args.userId,
      address: challenge.address,
      provider: challenge.provider,
      pubKey: args.pubKey,
      chainId: challenge.chainId,
      verifiedAt: args.now,
    })
    .returning();
  await recordActivity(db, { userId: args.userId, type: "wallet.verified", subjectType: "wallet", subjectId: link!.id, payload: { address: link!.address, provider: link!.provider } });
  return toWalletLinkDto(link!);
}

export async function activeWallet(db: DbExecutor, userId: string) {
  const [row] = await db
    .select()
    .from(walletLinks)
    .where(and(eq(walletLinks.userId, userId), isNull(walletLinks.revokedAt)))
    .limit(1);
  return row ?? null;
}

export async function revokeWallet(db: DbExecutor, userId: string, linkId: string, now: Date): Promise<void> {
  const updated = await db
    .update(walletLinks)
    .set({ revokedAt: now })
    .where(and(eq(walletLinks.id, linkId), eq(walletLinks.userId, userId), isNull(walletLinks.revokedAt)))
    .returning({ id: walletLinks.id });
  if (updated.length === 0) throw errors.notFound("Linked wallet");
  await recordActivity(db, { userId, type: "wallet.revoked", subjectType: "wallet", subjectId: linkId });
}

/** A signed commitment must come from the user's verified wallet and sign the exact commitment message. */
export async function verifyCommitmentProof(db: DbExecutor, userId: string, proof: WalletProof | null, message: string): Promise<{ address: string; pubKey: string; signature: string }> {
  const link = await activeWallet(db, userId);
  if (!link) throw errors.walletRequired();
  if (!proof) throw errors.unprocessable("SIGNATURE_REQUIRED", "Sign the commitment with your verified wallet to commit to a paid guild");
  if (proof.address !== link.address) throw errors.unprocessable("WRONG_WALLET", "Sign with the wallet linked to your account");
  if (proof.pubKey !== link.pubKey) throw errors.unprocessable("WRONG_WALLET", "The public key does not match your verified wallet");
  const valid = await verifyAdr36(proof, message);
  if (!valid) throw errors.unprocessable("INVALID_SIGNATURE", "The commitment signature is invalid");
  return { address: proof.address, pubKey: proof.pubKey, signature: proof.signature };
}

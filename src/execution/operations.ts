/**
 * ALLO network operations. Inference fees are paid with allora-chain's FundTopic message. Every
 * operation records its execution mode:
 *  - simulation: executed against simulated balances, labelled as such, never touches a chain;
 *  - testnet / mainnet: the server prepares the exact message, the participant's wallet signs and
 *    broadcasts it, and the server marks it confirmed only after finding the transaction on chain
 *    with the expected sender, topic, amount and operation-bound memo.
 */
import { and, desc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { ASSETS, parseUnits } from "@allora-global/shared/domain";
import { FUND_TOPIC_TYPE_URL } from "@allora-global/shared/allora";
import type { OperationDto, OperationRejectedInput, Page, TopicFundInput, WalletDto } from "@allora-global/shared/contracts";
import type { DbExecutor } from "../platform/db/client";
import { operations, simulatedAccounts, topicFunding } from "../platform/db/schema";
import { errors } from "../platform/errors";
import { uuidv7 } from "../platform/ids";
import { MINUTE } from "../platform/clock";
import { walletNetwork } from "../platform/config";
import type { AppDeps } from "../platform/context";
import { decodeCursor, encodeCursor } from "../platform/pagination";
import { recordActivity } from "../application/activity";
import { activeWallet, toWalletLinkDto } from "../participant/wallets";
import { getFormationTopic } from "../intelligence/topic";

type OperationRow = typeof operations.$inferSelect;

const FAUCET_COOLDOWN_MS = 10 * MINUTE;
const FAUCET_GRANTS = [
  { asset: "ALLO" as const, amount: parseUnits("50", ASSETS.ALLO.decimals) },
  { asset: "USDC_SIM" as const, amount: parseUnits("100", ASSETS.USDC_SIM.decimals) },
];
const PREPARED_TTL_MS = 30 * MINUTE;
const MAX_VERIFY_ATTEMPTS = 60;

export function explorerTxUrl(deps: AppDeps, op: Pick<OperationRow, "txHash" | "executionMode">): string | null {
  if (!op.txHash || op.executionMode === "simulation") return null;
  return `${walletNetwork(deps.config).explorerUrl.replace(/\/$/, "")}/tx/${op.txHash}`;
}

export function toOperationDto(deps: AppDeps, op: OperationRow): OperationDto {
  return {
    id: op.id,
    kind: op.kind,
    executionMode: op.executionMode,
    status: op.status,
    chainId: op.chainId,
    fromAddress: op.fromAddress,
    target: op.target,
    asset: op.asset,
    amount: op.amount,
    memo: op.memo,
    preparedMessage: op.preparedMessage,
    txHash: op.txHash,
    blockHeight: op.blockHeight,
    explorerUrl: explorerTxUrl(deps, op),
    errorCode: op.errorCode,
    errorMessage: op.errorMessage,
    createdAt: op.createdAt.toISOString(),
    updatedAt: op.updatedAt.toISOString(),
    confirmedAt: op.confirmedAt?.toISOString() ?? null,
  };
}

async function requireWallet(db: DbExecutor, userId: string) {
  const link = await activeWallet(db, userId);
  if (!link) throw errors.walletRequired();
  return link;
}

export async function walletOverview(deps: AppDeps, userId: string): Promise<WalletDto> {
  const link = await activeWallet(deps.db, userId);
  const balances = await deps.db.select().from(simulatedAccounts).where(eq(simulatedAccounts.userId, userId));
  const network = walletNetwork(deps.config);
  let onChain: WalletDto["onChain"] = { status: "unavailable", chainId: network.chainId, amount: null, fetchedAt: null, error: null };
  if (link) {
    try {
      const amount = await deps.chain.balance(link.address, "uallo");
      onChain = { status: "ok", chainId: network.chainId, amount, fetchedAt: deps.clock.now().toISOString(), error: null };
    } catch (error) {
      onChain = { status: "error", chainId: network.chainId, amount: null, fetchedAt: deps.clock.now().toISOString(), error: (error as Error).message };
    }
  }
  return {
    link: link ? toWalletLinkDto(link) : null,
    executionMode: deps.config.ALLORA_EXECUTION_MODE,
    simulatedBalances: (["ALLO", "USDC_SIM"] as const).map((asset) => {
      const row = balances.find((b) => b.asset === asset);
      return { asset, amount: row?.balance ?? "0", lastFaucetAt: row?.lastFaucetAt?.toISOString() ?? null };
    }),
    onChain,
  };
}

/** Credit simulated ALLO and stablecoin for local walkthroughs. Requires a verified wallet, like a testnet faucet. */
export async function simulationFaucet(deps: AppDeps, userId: string): Promise<OperationDto[]> {
  if (deps.config.NODE_ENV === "production") throw errors.featureDisabled("The simulation faucet");
  const now = deps.clock.now();
  return deps.db.transaction(async (tx) => {
    const link = await requireWallet(tx, userId);
    const rows = await tx.select().from(simulatedAccounts).where(eq(simulatedAccounts.userId, userId));
    const last = rows.map((r) => r.lastFaucetAt?.getTime() ?? 0).reduce((a, b) => Math.max(a, b), 0);
    if (now.getTime() - last < FAUCET_COOLDOWN_MS) {
      const waitMin = Math.ceil((FAUCET_COOLDOWN_MS - (now.getTime() - last)) / MINUTE);
      throw errors.conflict("FAUCET_COOLDOWN", `The simulation faucet can be used again in ${waitMin} minute(s)`);
    }
    const created: OperationRow[] = [];
    for (const grant of FAUCET_GRANTS) {
      await tx
        .insert(simulatedAccounts)
        .values({ userId, asset: grant.asset, balance: grant.amount.toString(), lastFaucetAt: now })
        .onConflictDoUpdate({
          target: [simulatedAccounts.userId, simulatedAccounts.asset],
          set: { balance: sql`${simulatedAccounts.balance} + ${grant.amount.toString()}::numeric`, lastFaucetAt: now },
        });
      const [op] = await tx
        .insert(operations)
        .values({
          id: uuidv7(now.getTime()),
          userId,
          kind: "simulation_faucet",
          executionMode: "simulation",
          status: "confirmed",
          fromAddress: link.address,
          target: { account: "simulated-custody" },
          asset: grant.asset,
          amount: grant.amount.toString(),
          memo: "Simulation faucet credit (no chain involved)",
          idempotencyKey: `faucet:${now.getTime()}:${grant.asset}`,
          confirmedAt: now,
        })
        .returning();
      created.push(op!);
    }
    return created.map((op) => toOperationDto(deps, op));
  });
}

/**
 * Pay formation-topic inference fees in ALLO. Idempotent per (user, Idempotency-Key): a retried
 * request returns the same operation instead of preparing or debiting twice.
 */
export async function prepareTopicFund(deps: AppDeps, userId: string, input: TopicFundInput, idempotencyKey: string): Promise<OperationDto> {
  const now = deps.clock.now();
  const mode = deps.config.ALLORA_EXECUTION_MODE;
  let amount: bigint;
  try {
    amount = parseUnits(input.amount, ASSETS.ALLO.decimals);
  } catch (error) {
    throw errors.validation((error as Error).message, { field: "amount" });
  }
  if (amount <= 0n) throw errors.validation("Amount must be greater than zero", { field: "amount" });

  return deps.db.transaction(async (tx) => {
    const [existing] = await tx
      .select()
      .from(operations)
      .where(and(eq(operations.userId, userId), eq(operations.idempotencyKey, idempotencyKey)))
      .limit(1);
    if (existing) {
      if (existing.kind !== "topic_fund" || existing.amount !== amount.toString()) {
        throw errors.conflict("IDEMPOTENCY_KEY_REUSED", "This idempotency key was used for a different request");
      }
      return toOperationDto(deps, existing);
    }
    const link = await requireWallet(tx, userId);
    const topic = await getFormationTopic(tx);
    const id = uuidv7(now.getTime());
    const memo = `allora-global:op:${id}`;

    if (mode === "simulation") {
      const debited = await tx
        .update(simulatedAccounts)
        .set({ balance: sql`${simulatedAccounts.balance} - ${amount.toString()}::numeric` })
        .where(and(eq(simulatedAccounts.userId, userId), eq(simulatedAccounts.asset, "ALLO"), sql`${simulatedAccounts.balance} >= ${amount.toString()}::numeric`))
        .returning({ balance: simulatedAccounts.balance });
      if (debited.length === 0) throw errors.unprocessable("INSUFFICIENT_SIMULATED_BALANCE", "Your simulated ALLO balance is too low; use the simulation faucet");
      const [op] = await tx
        .insert(operations)
        .values({
          id,
          userId,
          kind: "topic_fund",
          executionMode: "simulation",
          status: "confirmed",
          fromAddress: link.address,
          target: { formationTopic: topic.key, alloraTopicId: "simulated" },
          asset: "ALLO",
          amount: amount.toString(),
          memo,
          idempotencyKey,
          confirmedAt: now,
        })
        .returning();
      await tx.insert(topicFunding).values({ id: uuidv7(), topicId: topic.id, operationId: id, source: "operation", executionMode: "simulation", amount: amount.toString() });
      await recordActivity(tx, { userId, type: "operation.updated", subjectType: "operation", subjectId: id, payload: { status: "confirmed", mode: "simulation" }, isSimulated: true });
      return toOperationDto(deps, op!);
    }

    const network = walletNetwork(deps.config);
    const fundTopicId = deps.config.ALLORA_FUND_TOPIC_ID!;
    const [op] = await tx
      .insert(operations)
      .values({
        id,
        userId,
        kind: "topic_fund",
        executionMode: mode,
        status: "prepared",
        chainId: network.chainId,
        fromAddress: link.address,
        target: { alloraTopicId: fundTopicId, formationTopic: topic.key },
        asset: "ALLO",
        amount: amount.toString(),
        memo,
        preparedMessage: {
          typeUrl: FUND_TOPIC_TYPE_URL,
          value: { sender: link.address, topicId: String(fundTopicId), amount: amount.toString() },
          memo,
          chainId: network.chainId,
          gasPrice: network.gasPrice,
        },
        idempotencyKey,
        expiresAt: new Date(now.getTime() + PREPARED_TTL_MS),
      })
      .returning();
    return toOperationDto(deps, op!);
  });
}

async function ownOperation(db: DbExecutor, userId: string, operationId: string): Promise<OperationRow> {
  const [op] = await db.select().from(operations).where(and(eq(operations.id, operationId), eq(operations.userId, userId))).limit(1);
  if (!op) throw errors.notFound("Operation");
  return op;
}

export async function markAwaitingSignature(deps: AppDeps, userId: string, operationId: string): Promise<OperationDto> {
  const op = await ownOperation(deps.db, userId, operationId);
  if (op.status === "awaiting_signature") return toOperationDto(deps, op);
  if (op.status !== "prepared") throw errors.conflict("OPERATION_NOT_PREPARED", `Operation is ${op.status}`);
  if (op.expiresAt && op.expiresAt.getTime() <= deps.clock.now().getTime()) throw errors.conflict("OPERATION_EXPIRED", "This operation expired; prepare a new one");
  const [updated] = await deps.db
    .update(operations)
    .set({ status: "awaiting_signature", updatedAt: deps.clock.now() })
    .where(and(eq(operations.id, op.id), eq(operations.status, "prepared")))
    .returning();
  return toOperationDto(deps, updated ?? op);
}

export async function reportRejected(deps: AppDeps, userId: string, operationId: string, input: OperationRejectedInput): Promise<OperationDto> {
  const op = await ownOperation(deps.db, userId, operationId);
  if (!["prepared", "awaiting_signature"].includes(op.status)) throw errors.conflict("OPERATION_NOT_PENDING", `Operation is ${op.status}`);
  const status = input.reason === "user_rejected" ? "rejected" : "failed";
  const [updated] = await deps.db
    .update(operations)
    .set({ status, errorCode: input.reason.toUpperCase(), errorMessage: input.message ?? null, updatedAt: deps.clock.now() })
    .where(eq(operations.id, op.id))
    .returning();
  await recordActivity(deps.db, { userId, type: "operation.updated", subjectType: "operation", subjectId: op.id, payload: { status } });
  return toOperationDto(deps, updated!);
}

export async function reportSubmitted(deps: AppDeps, userId: string, operationId: string, txHash: string): Promise<OperationDto> {
  const op = await ownOperation(deps.db, userId, operationId);
  const hash = txHash.toUpperCase();
  if (op.status === "submitted" || op.status === "confirmed") {
    if (op.txHash !== hash) throw errors.conflict("TX_HASH_MISMATCH", "A different transaction was already reported for this operation");
    return toOperationDto(deps, op);
  }
  if (op.executionMode === "simulation") throw errors.conflict("SIMULATED_OPERATION", "Simulated operations are not broadcast");
  if (!["prepared", "awaiting_signature"].includes(op.status)) throw errors.conflict("OPERATION_NOT_PENDING", `Operation is ${op.status}`);
  try {
    await deps.db
      .update(operations)
      .set({ status: "submitted", txHash: hash, submittedAt: deps.clock.now(), updatedAt: deps.clock.now() })
      .where(eq(operations.id, op.id));
  } catch {
    throw errors.conflict("TX_ALREADY_CLAIMED", "This transaction hash is already attached to another operation");
  }
  const [fresh] = await deps.db.select().from(operations).where(eq(operations.id, op.id)).limit(1);
  return toOperationDto(deps, await verifySubmitted(deps, fresh!));
}

/** Server-side verification of a reported transaction; never trusts client-supplied status. */
export async function verifySubmitted(deps: AppDeps, op: OperationRow): Promise<OperationRow> {
  if (op.status !== "submitted" || !op.txHash) return op;
  const now = deps.clock.now();
  const update = async (values: Partial<OperationRow>) => {
    const [row] = await deps.db
      .update(operations)
      .set({ ...values, updatedAt: now })
      .where(and(eq(operations.id, op.id), eq(operations.status, "submitted")))
      .returning();
    if (row && row.status !== "submitted") {
      await recordActivity(deps.db, { userId: op.userId, type: "operation.updated", subjectType: "operation", subjectId: op.id, payload: { status: row.status } });
    }
    return row ?? op;
  };

  let tx;
  try {
    tx = await deps.chain.tx(op.txHash);
  } catch (error) {
    deps.log.warn({ err: error, operationId: op.id }, "transaction lookup failed");
    return update({ verificationAttempts: op.verificationAttempts + 1 });
  }
  if (!tx) {
    if (op.verificationAttempts + 1 >= MAX_VERIFY_ATTEMPTS) {
      return update({ status: "failed", errorCode: "TX_NOT_FOUND", errorMessage: "The transaction was not found on chain", verificationAttempts: op.verificationAttempts + 1 });
    }
    return update({ verificationAttempts: op.verificationAttempts + 1 });
  }
  if (tx.code !== 0) {
    return update({ status: "failed", blockHeight: tx.height, errorCode: `TX_CODE_${tx.code}`, errorMessage: tx.rawLog.slice(0, 500) });
  }
  const expected = op.preparedMessage;
  const matching = tx.messages.find(
    (m) =>
      m["@type"] === FUND_TOPIC_TYPE_URL &&
      m.sender === op.fromAddress &&
      String(m.topic_id) === String(expected?.value.topicId) &&
      String(m.amount) === op.amount,
  );
  if (!matching || tx.memo !== op.memo) {
    return update({
      status: "failed",
      blockHeight: tx.height,
      errorCode: "TX_MISMATCH",
      errorMessage: "The transaction does not contain the prepared FundTopic message and memo",
    });
  }
  const row = await update({ status: "confirmed", blockHeight: tx.height, confirmedAt: now });
  if (row.status === "confirmed") {
    const topic = await getFormationTopic(deps.db);
    await deps.db.insert(topicFunding).values({
      id: uuidv7(),
      topicId: topic.id,
      operationId: op.id,
      source: "operation",
      executionMode: op.executionMode,
      amount: op.amount,
    });
  }
  return row;
}

/** Scheduler task: verify submitted transactions and expire stale prepared operations. */
export async function processPendingOperations(deps: AppDeps, limit = 20): Promise<number> {
  const now = deps.clock.now();
  const expired = await deps.db
    .update(operations)
    .set({ status: "expired", updatedAt: now })
    .where(and(inArray(operations.status, ["prepared", "awaiting_signature"]), lt(operations.expiresAt, now)))
    .returning({ id: operations.id });
  const submitted = await deps.db.select().from(operations).where(eq(operations.status, "submitted")).limit(limit);
  for (const op of submitted) await verifySubmitted(deps, op);
  return expired.length + submitted.length;
}

export async function getOperation(deps: AppDeps, userId: string, operationId: string): Promise<OperationDto> {
  let op = await ownOperation(deps.db, userId, operationId);
  if (op.status === "submitted") op = await verifySubmitted(deps, op);
  return toOperationDto(deps, op);
}

export async function listOperations(deps: AppDeps, userId: string, cursor: string | undefined, limit: number): Promise<Page<OperationDto>> {
  const after = decodeCursor(cursor);
  const rows = await deps.db
    .select()
    .from(operations)
    .where(
      and(
        eq(operations.userId, userId),
        after ? or(lt(operations.createdAt, after.createdAt), and(eq(operations.createdAt, after.createdAt), lt(operations.id, after.id))) : undefined,
      ),
    )
    .orderBy(desc(operations.createdAt), desc(operations.id))
    .limit(limit + 1);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  return { items: page.map((r) => toOperationDto(deps, r)), nextCursor: rows.length > limit && last ? encodeCursor(last.createdAt, last.id) : null };
}

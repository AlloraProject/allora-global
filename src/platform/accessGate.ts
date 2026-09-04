/**
 * Decides whether a credential may open the identity space. The browser only forwards the
 * raw value; acceptance is decided here.
 *
 * A mainnet acceptance requires a signature over the statement from `accessStatement` and a
 * live account read from Allora mainnet. The local development credential is accepted only
 * when simulation is explicitly enabled, and the result is marked simulation.
 */
import { fromBase64 } from "@cosmjs/encoding";
import { verifyAdr36 } from "../participant/wallets";

export type AccountLookup = (address: string) => Promise<"found" | "missing" | "unreachable">;

export type AccessDecision =
  | { authorized: true; mode: "simulation" | "mainnet"; address: string | null }
  | { authorized: false };

const SIMULATION_CREDENTIAL = "simulation";

export function accessStatement(address: string): string {
  return `Allora Labs identity access\nAddress: ${address}`;
}

function decodeCredential(credential: string): string | null {
  const trimmed = credential.trim();
  if (trimmed.length < 4 || trimmed.length > 4096 || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(trimmed)) return null;
  try {
    const bytes = fromBase64(trimmed.replace(/-/g, "+").replace(/_/g, "/"));
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (text.includes("\u0000")) return null;
    return text;
  } catch {
    return null;
  }
}

export async function evaluateAccessCredential(credential: string, allowSimulation: boolean, lookupAccount: AccountLookup): Promise<AccessDecision> {
  const text = decodeCredential(credential);
  if (text === null) return { authorized: false };
  if (text === SIMULATION_CREDENTIAL) {
    return allowSimulation ? { authorized: true, mode: "simulation", address: null } : { authorized: false };
  }

  let parsed: { address?: unknown; pubKey?: unknown; signature?: unknown };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    return { authorized: false };
  }
  if (typeof parsed.address !== "string" || typeof parsed.pubKey !== "string" || typeof parsed.signature !== "string") {
    return { authorized: false };
  }
  if (!parsed.address.startsWith("allo1")) return { authorized: false };

  const signed = await verifyAdr36(
    { address: parsed.address, pubKey: parsed.pubKey, signature: parsed.signature },
    accessStatement(parsed.address),
  );
  if (!signed) return { authorized: false };

  const account = await lookupAccount(parsed.address);
  if (account !== "found") return { authorized: false };
  return { authorized: true, mode: "mainnet", address: parsed.address };
}

/**
 * Guild Vault state machine (research paper §7.2, Eqs. 7.1–7.2):
 *   Created → Funded → Active → Submitted,
 *   Submitted → {Settled, Refunded, Disputed}, Disputed → {Settled, Refunded}.
 * The paper's economic flow routes timeouts to refunds; this table makes the pre-activation
 * timeout/cancellation paths (Created/Funded/Active → Refunded) explicit transitions.
 */
export const VAULT_STATES = ["created", "funded", "active", "submitted", "settled", "refunded", "disputed"] as const;
export type VaultState = (typeof VAULT_STATES)[number];

export const VAULT_TRANSITIONS: Readonly<Record<VaultState, readonly VaultState[]>> = Object.freeze({
  created: ["funded", "refunded"],
  funded: ["active", "refunded"],
  active: ["submitted", "refunded"],
  submitted: ["settled", "refunded", "disputed"],
  disputed: ["settled", "refunded"],
  settled: [],
  refunded: [],
});

export const TERMINAL_VAULT_STATES: readonly VaultState[] = ["settled", "refunded"];

export function canTransition(from: VaultState, to: VaultState): boolean {
  return VAULT_TRANSITIONS[from].includes(to);
}

export const VAULT_ENTRY_KINDS = ["deposit", "payout", "refund", "fee"] as const;
export type VaultEntryKind = (typeof VAULT_ENTRY_KINDS)[number];

export interface AssetLedgerTotals {
  deposits: bigint;
  payouts: bigint;
  refunds: bigint;
  fees: bigint;
  balance: bigint;
}

/** Eq. 7.3: Σ deposits = Σ payouts + Σ refunds + fees + remaining balance, per asset. */
export function isConserved(t: AssetLedgerTotals): boolean {
  return t.balance >= 0n && t.deposits === t.payouts + t.refunds + t.fees + t.balance;
}

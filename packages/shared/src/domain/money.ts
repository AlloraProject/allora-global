/**
 * Assets accepted by Guild Vaults. ALLO's base denomination and 18-decimal display exponent are
 * taken from the Cosmos chain registry (allora/assetlist.json). The stablecoin entry exists only
 * inside the simulator: no stablecoin denomination on Allora has been verified, so none is invented.
 */
export interface AssetDefinition {
  code: "ALLO" | "USDC_SIM";
  symbol: string;
  name: string;
  baseDenom: string;
  decimals: number;
  /** True when the asset can move on a real Allora network. */
  liveCapable: boolean;
}

export const ASSETS: Record<AssetDefinition["code"], AssetDefinition> = {
  ALLO: { code: "ALLO", symbol: "ALLO", name: "Allora", baseDenom: "uallo", decimals: 18, liveCapable: true },
  USDC_SIM: {
    code: "USDC_SIM",
    symbol: "USDC·sim",
    name: "Simulated stablecoin",
    baseDenom: "usdc-sim",
    decimals: 6,
    liveCapable: false,
  },
};

export type AssetCode = AssetDefinition["code"];
export const ASSET_CODES = Object.keys(ASSETS) as AssetCode[];

const DECIMAL_PATTERN = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;

/** Parse a human-readable decimal amount into integer base units without floating point. */
export function parseUnits(display: string, decimals: number): bigint {
  const value = display.trim();
  if (!DECIMAL_PATTERN.test(value)) throw new Error(`Invalid amount: "${display}"`);
  const [whole = "0", fraction = ""] = value.split(".");
  if (fraction.length > decimals) throw new Error(`Amount "${display}" has more than ${decimals} decimal places`);
  return BigInt(whole) * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0");
}

/** Format integer base units as a decimal string, trimming trailing zeros. */
export function formatUnits(base: bigint | string, decimals: number, maxFractionDigits = decimals): string {
  const amount = typeof base === "string" ? BigInt(base) : base;
  const negative = amount < 0n;
  const abs = negative ? -amount : amount;
  const unit = 10n ** BigInt(decimals);
  const whole = abs / unit;
  let fraction = (abs % unit).toString().padStart(decimals, "0").slice(0, maxFractionDigits);
  fraction = fraction.replace(/0+$/, "");
  const text = fraction.length > 0 ? `${whole}.${fraction}` : whole.toString();
  return negative ? `-${text}` : text;
}

export function formatAsset(base: bigint | string, code: AssetCode, maxFractionDigits = 4): string {
  const asset = ASSETS[code];
  return `${formatUnits(base, asset.decimals, maxFractionDigits)} ${asset.symbol}`;
}

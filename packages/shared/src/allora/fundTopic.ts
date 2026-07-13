/**
 * Minimal protobuf codec for allora-chain's FundTopicRequest, the message that "sends funds to a
 * topic to be used for paying for inferences". Verified against allora-chain v0.17.0,
 * x/emissions/proto/emissions/v10/tx.proto:
 *
 *   message FundTopicRequest { string sender = 1; uint64 topic_id = 2; string amount = 3; }  // amount: cosmos.Int in uallo
 *
 * The shape matches what CosmJS's Registry expects from a ts-proto generated type.
 */
export const FUND_TOPIC_TYPE_URL = "/emissions.v10.FundTopicRequest";

export interface FundTopicRequest {
  sender: string;
  topicId: bigint;
  /** Integer amount in uallo (1 ALLO = 10^18 uallo). */
  amount: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function pushVarint(out: number[], value: bigint): void {
  let v = value;
  while (v > 0x7fn) {
    out.push(Number((v & 0x7fn) | 0x80n));
    v >>= 7n;
  }
  out.push(Number(v));
}

function pushString(out: number[], field: number, text: string): void {
  if (text.length === 0) return;
  const bytes = encoder.encode(text);
  pushVarint(out, BigInt((field << 3) | 2));
  pushVarint(out, BigInt(bytes.length));
  for (const b of bytes) out.push(b);
}

export function encodeFundTopicRequest(message: FundTopicRequest): Uint8Array {
  if (!/^\d+$/.test(message.amount)) throw new Error("amount must be an integer string in uallo");
  const out: number[] = [];
  pushString(out, 1, message.sender);
  if (message.topicId > 0n) {
    pushVarint(out, BigInt((2 << 3) | 0));
    pushVarint(out, message.topicId);
  }
  pushString(out, 3, message.amount);
  return Uint8Array.from(out);
}

export function decodeFundTopicRequest(bytes: Uint8Array): FundTopicRequest {
  const result: FundTopicRequest = { sender: "", topicId: 0n, amount: "" };
  let pos = 0;
  const readVarint = (): bigint => {
    let shift = 0n;
    let value = 0n;
    for (;;) {
      if (pos >= bytes.length) throw new Error("truncated varint");
      const byte = bytes[pos++] as number;
      value |= BigInt(byte & 0x7f) << shift;
      if ((byte & 0x80) === 0) return value;
      shift += 7n;
    }
  };
  while (pos < bytes.length) {
    const tag = Number(readVarint());
    const field = tag >> 3;
    const wire = tag & 7;
    if (wire === 0) {
      const v = readVarint();
      if (field === 2) result.topicId = v;
    } else if (wire === 2) {
      const len = Number(readVarint());
      const chunk = bytes.subarray(pos, pos + len);
      pos += len;
      if (field === 1) result.sender = decoder.decode(chunk);
      else if (field === 3) result.amount = decoder.decode(chunk);
    } else {
      throw new Error(`unsupported wire type ${wire}`);
    }
  }
  return result;
}

/** GeneratedType for `new Registry([[FUND_TOPIC_TYPE_URL, FundTopicRequestType]])` in CosmJS. */
export const FundTopicRequestType = {
  encode(message: FundTopicRequest) {
    const bytes = encodeFundTopicRequest(message);
    return { finish: () => bytes };
  },
  decode(input: Uint8Array): FundTopicRequest {
    return decodeFundTopicRequest(input);
  },
  fromPartial(object: Partial<{ sender: string; topicId: bigint | number | string; amount: string }>): FundTopicRequest {
    return { sender: object.sender ?? "", topicId: BigInt(object.topicId ?? 0), amount: object.amount ?? "0" };
  },
};

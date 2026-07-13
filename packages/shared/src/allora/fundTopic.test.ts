import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FundTopicRequestType, decodeFundTopicRequest, encodeFundTopicRequest } from "./fundTopic";

describe("FundTopicRequest protobuf codec", () => {
  const message = { sender: "allo1qqqsyqcyq5rqwzqfpg9scrgwpugpzysn7ruj9l", topicId: 69n, amount: "1000000000000000000" };

  it("encodes fields 1, 2 and 3 with the expected wire format", () => {
    const bytes = encodeFundTopicRequest(message);
    assert.equal(bytes[0], 0x0a); // field 1, length-delimited
    const topicTagIndex = 2 + message.sender.length;
    assert.equal(bytes[topicTagIndex], 0x10); // field 2, varint
    assert.equal(bytes[topicTagIndex + 1], 69);
    assert.equal(bytes[topicTagIndex + 2], 0x1a); // field 3, length-delimited
  });

  it("round-trips through decode, including multi-byte varints", () => {
    for (const topicId of [1n, 127n, 128n, 300n, 2n ** 40n]) {
      const decoded = decodeFundTopicRequest(encodeFundTopicRequest({ ...message, topicId }));
      assert.deepEqual(decoded, { ...message, topicId });
    }
  });

  it("exposes a CosmJS-compatible generated type", () => {
    const partial = FundTopicRequestType.fromPartial({ sender: message.sender, topicId: 69, amount: message.amount });
    const bytes = FundTopicRequestType.encode(partial).finish();
    assert.deepEqual(FundTopicRequestType.decode(bytes), message);
  });

  it("rejects non-integer amounts", () => {
    assert.throws(() => encodeFundTopicRequest({ ...message, amount: "1.5" }));
  });
});

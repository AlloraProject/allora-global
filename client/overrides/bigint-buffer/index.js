"use strict";

function asBuffer(buf, name) {
  if (Buffer.isBuffer(buf) || buf instanceof Uint8Array) return Buffer.from(buf);
  throw new TypeError(`${name}: expected a Buffer`);
}

function asBigInt(num, name) {
  if (typeof num !== "bigint") throw new TypeError(`${name}: expected a bigint`);
  return num;
}

function asWidth(width, name) {
  if (!Number.isInteger(width) || width < 0) throw new TypeError(`${name}: expected a non-negative integer width`);
  return width;
}

function toBigIntLE(buf) {
  const reversed = asBuffer(buf, "toBigIntLE");
  reversed.reverse();
  const hex = reversed.toString("hex");
  return hex.length === 0 ? 0n : BigInt(`0x${hex}`);
}

function toBigIntBE(buf) {
  const hex = asBuffer(buf, "toBigIntBE").toString("hex");
  return hex.length === 0 ? 0n : BigInt(`0x${hex}`);
}

function toBufferLE(num, width) {
  const hex = asBigInt(num, "toBufferLE").toString(16);
  const size = asWidth(width, "toBufferLE");
  const buffer = Buffer.from(hex.padStart(size * 2, "0").slice(0, size * 2), "hex");
  buffer.reverse();
  return buffer;
}

function toBufferBE(num, width) {
  const hex = asBigInt(num, "toBufferBE").toString(16);
  const size = asWidth(width, "toBufferBE");
  return Buffer.from(hex.padStart(size * 2, "0").slice(0, size * 2), "hex");
}

module.exports = { toBigIntLE, toBigIntBE, toBufferLE, toBufferBE };

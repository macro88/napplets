import { verifyEvent } from "nostr-tools/pure";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { decode } from "light-bolt11-decoder";
import { bech32 } from "@scure/base";
import { keyPattern } from "./model.ts";
import type { NostrEvent } from "@napplet/sdk";

function single(event: NostrEvent, key: string) {
  const tags = event.tags.filter((t) => t[0] === key);
  return tags.length === 1 ? tags[0]?.[1] : undefined;
}
export function zapDetails(receipt: NostrEvent, target: string, sent: boolean) {
  try {
    if (receipt.kind !== 9735 || !verifyEvent(receipt)) return;
    const recipient = single(receipt, "p");
    const description = single(receipt, "description");
    const bolt = single(receipt, "bolt11");
    if (!recipient || !keyPattern.test(recipient) || !description || !bolt)
      return;
    const request = JSON.parse(description) as NostrEvent;
    if (
      request.kind !== 9734 ||
      !verifyEvent(request) ||
      single(request, "p") !== recipient
    )
      return;
    if ((sent ? request.pubkey : recipient) !== target) return;
    if (
      receipt.tags.some((t) => t[0] === "P") &&
      single(receipt, "P") !== request.pubkey
    )
      return;
    for (const key of ["e", "a"]) {
      const a = request.tags.filter((t) => t[0] === key);
      const b = receipt.tags.filter((t) => t[0] === key);
      if (a.length > 1 || b.length !== a.length || a[0]?.[1] !== b[0]?.[1])
        return;
    }
    const sections: { name: string; value?: unknown }[] = decode(bolt).sections;
    const section = (key: string) => sections.filter((s) => s.name === key);
    const hash = bytesToHex(sha256(new TextEncoder().encode(description)));
    const msats = String(section("amount")[0]?.value ?? "");
    if (
      section("description_hash").length !== 1 ||
      section("description_hash")[0]?.value !== hash ||
      !/^\d+$/.test(msats) ||
      Number(msats) <= 0 ||
      !Number.isSafeInteger(Number(msats))
    )
      return;
    if (
      request.tags.some((t) => t[0] === "amount") &&
      single(request, "amount") !== msats
    )
      return;
    const preimage = single(receipt, "preimage");
    if (preimage !== undefined) {
      if (!keyPattern.test(preimage)) return;
      const bytes = Uint8Array.from(preimage.match(/../g)!, (byte) =>
        parseInt(byte, 16),
      );
      if (section("payment_hash")[0]?.value !== bytesToHex(sha256(bytes)))
        return;
    }
    const lnurl = single(request, "lnurl");
    if (
      request.tags.some((t) => t[0] === "lnurl") &&
      (!lnurl || !decodeLnurl(lnurl))
    )
      return;
    return {
      recipient,
      sender: request.pubkey,
      sats: Number(msats) / 1000,
      comment: request.content,
      endpoint: lnurl ? decodeLnurl(lnurl) : undefined,
    };
  } catch {
    return;
  }
}
function decodeLnurl(encoded: string) {
  try {
    const value = bech32.decodeToBytes(encoded);
    const url = new URL(new TextDecoder().decode(value.bytes));
    return value.prefix === "lnurl" &&
      url.protocol === "https:" &&
      !url.username &&
      !url.password
      ? url.href
      : "";
  } catch {
    return "";
  }
}
export function serviceAddress(lud16: string, lud06 = "") {
  const match = /^([^@\s/]+)@([a-z\d.-]+)$/i.exec(lud16);
  return match
    ? "https://" +
        match[2] +
        "/.well-known/lnurlp/" +
        encodeURIComponent(match[1]!)
    : decodeLnurl(lud06);
}

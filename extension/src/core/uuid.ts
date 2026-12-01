import { randomBytes } from "node:crypto";

/**
 * RFC 9562 UUIDv7: 48-bit millisecond timestamp + random bits. Time-ordered
 * ids keep the server's primary-key index append-friendly, and because the id
 * is generated once per item, retried uploads de-duplicate server-side.
 */
export function uuidv7(now: number = Date.now()): string {
  const b = randomBytes(16);
  b.writeUIntBE(Math.max(0, Math.floor(now)), 0, 6);
  b[6] = (b[6]! & 0x0f) | 0x70; // version 7
  b[8] = (b[8]! & 0x3f) | 0x80; // RFC variant
  const h = b.toString("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

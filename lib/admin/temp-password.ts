/** Lowercase letters and digits minus look-alikes (0/o, 1/l/i). 31 symbols. */
export const TEMP_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

/**
 * A temporary password like "k7rm-qx4e-v2nt": easy to read aloud or type on a
 * phone, ~59 bits of entropy. Uses rejection sampling to avoid modulo bias.
 */
export function generateTempPassword(): string {
  const n = TEMP_PASSWORD_ALPHABET.length;
  const limit = 256 - (256 % n);
  const chars: string[] = [];
  const buf = new Uint8Array(32);
  while (chars.length < 12) {
    crypto.getRandomValues(buf);
    for (const b of buf) {
      if (b < limit && chars.length < 12) chars.push(TEMP_PASSWORD_ALPHABET[b % n]);
    }
  }
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map((g) => g.join("")).join("-");
}

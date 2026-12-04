import { randomInt } from "node:crypto";

// No 0/O, 1/I/L or U/V lookalikes: codes are typed on phones.
const ALPHABET = "ABCDEFGHJKMNPQRSTWXYZ23456789";
const LENGTH = 12;

/** A new random code in canonical form (upper case, no separators). */
export function generateInvitationCode(): string {
  let code = "";
  for (let i = 0; i < LENGTH; i++) code += ALPHABET.charAt(randomInt(ALPHABET.length));
  return code;
}

/** Canonical form of what the user typed: "k7qm-3xtp w9ad" → "K7QM3XTPW9AD". */
export function normalizeInvitationCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Display form: "K7QM3XTPW9AD" → "K7QM-3XTP-W9AD". */
export function formatInvitationCode(code: string): string {
  return code.match(/.{1,4}/g)?.join("-") ?? code;
}

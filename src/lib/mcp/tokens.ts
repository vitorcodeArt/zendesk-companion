import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

/** Token opaco: 32 bytes aleatórios em base64url. */
export const randomToken = () => randomBytes(32).toString("base64url");

/** Só o SHA-256 (hex) é guardado no banco. */
export const sha256Hex = (value: string) => createHash("sha256").update(value).digest("hex");

export function safeEqualHex(a: string, b: string): boolean {
  const x = Buffer.from(a, "hex");
  const y = Buffer.from(b, "hex");
  return x.length === y.length && timingSafeEqual(x, y);
}

/** PKCE S256: BASE64URL(SHA256(verifier)) (RFC 7636). */
export const pkceChallenge = (verifier: string) => createHash("sha256").update(verifier).digest("base64url");

/** code_verifier: 43–128 caracteres do conjunto não reservado (RFC 7636 §4.1). */
export const isValidVerifier = (v: string) => /^[A-Za-z0-9._~-]{43,128}$/.test(v);

/** code_challenge S256 tem sempre 43 caracteres base64url. */
export const isValidChallenge = (c: string) => /^[A-Za-z0-9_-]{43}$/.test(c);

export function verifyPkce(verifier: string, challenge: string): boolean {
  if (!isValidVerifier(verifier) || !isValidChallenge(challenge)) return false;
  const a = Buffer.from(pkceChallenge(verifier));
  const b = Buffer.from(challenge);
  return a.length === b.length && timingSafeEqual(a, b);
}

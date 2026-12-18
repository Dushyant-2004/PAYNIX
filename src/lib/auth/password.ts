import "server-only";
import bcrypt from "bcryptjs";

const BCRYPT_ROUNDS = 12;
// Valid cost-12 bcrypt hash used to equalize verification work when no password hash exists.
export const DUMMY_PASSWORD_HASH =
  "$2b$12$c5xK0vulRPJF7cdTIhoW8e41ssf.yWBPp.ZOnORWoQspF5looXb3u";

export function isPasswordLengthAllowed(password: string) {
  return new TextEncoder().encode(password).byteLength <= 72;
}

export function hashPassword(password: string) {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export function verifyPassword(password: string, passwordHash: string) {
  return bcrypt.compare(password, passwordHash);
}

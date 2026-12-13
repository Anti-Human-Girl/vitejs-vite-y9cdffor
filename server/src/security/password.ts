import argon2 from 'argon2';

/** Argon2id with OWASP-recommended settings (19 MiB memory, 2 passes). */
const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19_456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, ARGON2_OPTIONS);
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false;
  }
}

/** A real hash of a random value, used so "unknown username" takes as long as "wrong password". */
let decoyHash: Promise<string> | undefined;
export function getDecoyHash(): Promise<string> {
  decoyHash ??= hashPassword(`decoy-${Math.random()}-${Date.now()}`);
  return decoyHash;
}

const COMMON = ['password', '123456', 'qwerty', 'letmein', 'welcome', 'shopify', 'oakandoutlay', 'oak&outlay', 'admin'];

/** Returns a plain-English problem, or null if the password is strong enough. */
export function passwordProblem(password: string, username: string): string | null {
  if (password.length < 14) return 'Please use at least 14 characters. A short sentence works well, like "Sand-colored mugs at 7am!"';
  if (password.length > 256) return 'That password is longer than 256 characters. Please use a shorter one.';
  const lower = password.toLowerCase();
  if (username && lower.includes(username.toLowerCase())) return 'Please don\'t include your username in your password.';
  if (COMMON.some((w) => lower.includes(w))) return 'That password contains a very common word that attackers try first. Please choose another.';
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(password)).length;
  if (kinds < 3) return 'Please mix at least three of: lowercase letters, capital letters, numbers, symbols.';
  return null;
}

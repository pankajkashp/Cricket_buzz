import argon2 from 'argon2';

/**
 * argon2id with the OWASP minimum profile: 19 MiB memory, 2 passes, 1 lane.
 * Memory-hard, so GPU brute force is expensive, and still fast enough (~tens of ms)
 * on a small free-tier CPU. The salt and parameters are stored inside the hash string.
 */
const OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 } as const;

export function hashPassword(plain: string): Promise<string> {
  return argon2.hash(plain, OPTIONS);
}

export async function verifyPassword(hash: string, plain: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, plain);
  } catch {
    return false; // malformed hash: treat as a failed login, never as a crash
  }
}

let dummyHash: Promise<string> | undefined;
/** A real hash of a random value, so a login for an unknown email costs the same as a wrong password. */
export function getDummyHash(): Promise<string> {
  dummyHash ??= hashPassword(`dummy-${Math.random()}-${Date.now()}`);
  return dummyHash;
}

import { hash, verify } from "@node-rs/argon2";

// Argon2id with OWASP-recommended minimums.
const OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, OPTS);

export async function verifyPassword(stored: string, password: string) {
  try {
    return await verify(stored, password);
  } catch {
    return false;
  }
}

// Used when the email doesn't exist, so failed logins take the same time either way.
let dummy: Promise<string> | null = null;
export async function burnPasswordCheck(password: string) {
  dummy ??= hashPassword("echelon-timing-dummy-" + Math.random());
  await verifyPassword(await dummy, password);
  return false;
}

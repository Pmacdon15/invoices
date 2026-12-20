import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Whether a value sent by a caller equals a configured secret, compared in
 * constant time so the response time doesn't reveal how much of it matched.
 * Both sides are hashed first, so values of different lengths compare safely.
 * An unset or empty secret never matches, so a missing setting fails closed.
 */
export function secretMatches(
  given: string | null | undefined,
  secret: string | undefined,
): boolean {
  if (!secret || !given) return false;
  const hash = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(hash(given), hash(secret));
}

/**
 * UUID generation shared by both domains.
 */

import { randomUUID } from "node:crypto";

/**
 * Creates a new UUID v4 string.
 *
 * @returns a lowercase RFC 4122 UUID
 */
export function createId(): string {
  return randomUUID();
}

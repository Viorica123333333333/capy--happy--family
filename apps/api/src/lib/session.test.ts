import { describe, expect, it } from "vitest";
import {
  generateSessionToken,
  getSessionExpiry,
  hashSessionToken,
  SESSION_DURATION_MS,
} from "./session.js";

describe("session utilities", () => {
  it("generates a cryptographically random 64-character hexadecimal token", () => {
    const first = generateSessionToken();
    const second = generateSessionToken();

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toMatch(/^[a-f0-9]{64}$/);
    expect(first).not.toBe(second);
  });

  it("produces a deterministic SHA-256 hash without storing the raw token", () => {
    const token = generateSessionToken();
    const hash = hashSessionToken(token);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hash).toBe(hashSessionToken(token));
    expect(hash).not.toBe(token);
  });

  it("sets the session expiry seven days after creation", () => {
    const now = new Date("2026-10-28T12:00:00.000Z");

    expect(getSessionExpiry(now).getTime() - now.getTime()).toBe(
      SESSION_DURATION_MS,
    );
  });
});

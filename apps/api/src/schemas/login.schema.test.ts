import { describe, expect, it } from "vitest";
import { loginSchema } from "./login.schema.js";

describe("loginSchema", () => {
  it("accepts valid credentials", () => {
    expect(
      loginSchema.safeParse({
        email: "user@example.com",
        password: "correct horse battery staple",
      }).success,
    ).toBe(true);
  });

  it("normalizes email addresses", () => {
    const result = loginSchema.safeParse({
      email: "  USER@EXAMPLE.COM ",
      password: "correct horse battery staple",
    });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.email).toBe("user@example.com");
    }
  });

  it("rejects invalid email addresses", () => {
    expect(
      loginSchema.safeParse({
        email: "not-an-email",
        password: "correct horse battery staple",
      }).success,
    ).toBe(false);
  });

  it("rejects an empty password", () => {
    expect(
      loginSchema.safeParse({
        email: "user@example.com",
        password: "",
      }).success,
    ).toBe(false);
  });

  it("rejects passwords exceeding the byte limit", () => {
    expect(
      loginSchema.safeParse({
        email: "user@example.com",
        password: "é".repeat(513),
      }).success,
    ).toBe(false);
  });

  it("rejects unexpected fields", () => {
    expect(
      loginSchema.safeParse({
        email: "user@example.com",
        password: "correct horse battery staple",
        isAdmin: true,
      }).success,
    ).toBe(false);
  });
});

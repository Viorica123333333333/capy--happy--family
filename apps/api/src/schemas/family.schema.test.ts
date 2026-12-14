import { describe, expect, it } from "vitest";
import { familySchema } from "./family.schema.js";

describe("familySchema", () => {
  it("accepts a valid family name and description", () => {
    const result = familySchema.safeParse({
      name: "The Capy Family",
      description: "Our happy family",
    });

    expect(result.success).toBe(true);
  });

  it("accepts a family without an optional description", () => {
    const result = familySchema.safeParse({
      name: "Happy Home",
    });

    expect(result.success).toBe(true);
  });

  it("trims whitespace from family names and descriptions", () => {
    const result = familySchema.safeParse({
      name: "  Capy Family  ",
      description: "  Our home  ",
    });

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.data.name).toBe("Capy Family");
      expect(result.data.description).toBe("Our home");
    }
  });

  it("rejects an empty family name", () => {
    const result = familySchema.safeParse({
      name: "   ",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a family name longer than 100 characters", () => {
    const result = familySchema.safeParse({
      name: "A".repeat(101),
    });

    expect(result.success).toBe(false);
  });

  it("rejects a description longer than 500 characters", () => {
    const result = familySchema.safeParse({
      name: "Capy Family",
      description: "A".repeat(501),
    });

    expect(result.success).toBe(false);
  });

  it("rejects unexpected fields", () => {
    const result = familySchema.safeParse({
      name: "Capy Family",
      role: "OWNER",
    });

    expect(result.success).toBe(false);
  });

  it("rejects a missing family name", () => {
    const result = familySchema.safeParse({
      description: "Our happy family",
    });

    expect(result.success).toBe(false);
  });
});

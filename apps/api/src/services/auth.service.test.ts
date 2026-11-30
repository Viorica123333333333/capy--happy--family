import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockCreate,
  mockFindUnique,
  mockSessionCreate,
  mockHashPassword,
  mockVerifyPassword,
  mockGenerateSessionToken,
  mockGetSessionExpiry,
  mockHashSessionToken,
} = vi.hoisted(() => ({
  mockCreate: vi.fn(),
  mockFindUnique: vi.fn(),
  mockSessionCreate: vi.fn(),
  mockHashPassword: vi.fn(),
  mockVerifyPassword: vi.fn(),
  mockGenerateSessionToken: vi.fn(),
  mockGetSessionExpiry: vi.fn(),
  mockHashSessionToken: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    user: {
      create: mockCreate,
      findUnique: mockFindUnique,
    },
    session: {
      create: mockSessionCreate,
    },
  },
}));

vi.mock("../lib/password.js", () => ({
  hashPassword: mockHashPassword,
  verifyPassword: mockVerifyPassword,
}));

vi.mock("../lib/session.js", () => ({
  generateSessionToken: mockGenerateSessionToken,
  getSessionExpiry: mockGetSessionExpiry,
  hashSessionToken: mockHashSessionToken,
}));

import { Prisma } from "../generated/prisma/client.js";
import { DUMMY_PASSWORD_HASH } from "../lib/dummy-password-hash.js";
import { loginUser, registerUser } from "./auth.service.js";

const validInput = {
  email: "capy@example.com",
  password: "A-long-and-unique-passphrase-2026!",
  name: "Capy Family",
};

const createdUser = {
  id: 1,
  email: validInput.email,
  name: validInput.name,
  emailVerifiedAt: null,
  createdAt: new Date("2026-10-28T12:00:00.000Z"),
};

describe("registerUser", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHashPassword.mockResolvedValue("$argon2id$test-hash");
  });

  it("hashes the password and creates an unverified user", async () => {
    mockCreate.mockResolvedValue(createdUser);

    const result = await registerUser(validInput);

    expect(mockHashPassword).toHaveBeenCalledWith(validInput.password);
    expect(mockCreate).toHaveBeenCalledWith({
      data: {
        email: validInput.email,
        passwordHash: "$argon2id$test-hash",
        name: validInput.name,
      },
      select: {
        id: true,
        email: true,
        name: true,
        emailVerifiedAt: true,
        createdAt: true,
      },
    });
    expect(result).toEqual(createdUser);
    expect(result).not.toHaveProperty("passwordHash");
  });

  it("creates a user when the optional name is omitted", async () => {
    mockCreate.mockResolvedValue({ ...createdUser, name: null });

    await registerUser({
      email: validInput.email,
      password: validInput.password,
    });

    expect(mockCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: {
          email: validInput.email,
          passwordHash: "$argon2id$test-hash",
        },
      }),
    );
  });

  it("converts a duplicate-email database error to an AppError", async () => {
    mockCreate.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError("Unique constraint failed", {
        code: "P2002",
        clientVersion: "test",
        meta: { target: ["email"] },
      }),
    );

    await expect(registerUser(validInput)).rejects.toMatchObject({
      name: "AppError",
      statusCode: 409,
      code: "EMAIL_ALREADY_REGISTERED",
    });
  });

  it("propagates unexpected database errors", async () => {
    const databaseError = new Error("Database unavailable");
    mockCreate.mockRejectedValue(databaseError);

    await expect(registerUser(validInput)).rejects.toBe(databaseError);
  });

  it("does not access the database if password hashing fails", async () => {
    const hashingError = new Error("Hashing failed");
    mockHashPassword.mockRejectedValue(hashingError);

    await expect(registerUser(validInput)).rejects.toBe(hashingError);
    expect(mockCreate).not.toHaveBeenCalled();
  });
});

describe("loginUser", () => {
  const token = "a".repeat(64);
  const tokenHash = "b".repeat(64);
  const expiresAt = new Date("2026-11-04T12:00:00.000Z");

  beforeEach(() => {
    vi.clearAllMocks();
    mockVerifyPassword.mockResolvedValue(true);
    mockGenerateSessionToken.mockReturnValue(token);
    mockHashSessionToken.mockReturnValue(tokenHash);
    mockGetSessionExpiry.mockReturnValue(expiresAt);
  });

  it("verifies credentials and creates a session with only the token hash", async () => {
    mockFindUnique.mockResolvedValue({
      ...createdUser,
      passwordHash: "$argon2id$stored-hash",
    });
    mockSessionCreate.mockResolvedValue({ id: 1 });

    const result = await loginUser({
      email: validInput.email,
      password: validInput.password,
    });

    expect(mockFindUnique).toHaveBeenCalledWith({
      where: { email: validInput.email },
      select: {
        id: true,
        email: true,
        name: true,
        emailVerifiedAt: true,
        passwordHash: true,
        createdAt: true,
      },
    });

    expect(mockVerifyPassword).toHaveBeenCalledWith(
      validInput.password,
      "$argon2id$stored-hash",
    );

    expect(mockSessionCreate).toHaveBeenCalledWith({
      data: {
        tokenHash,
        userId: createdUser.id,
        expiresAt,
      },
    });

    expect(result).toEqual({
      token,
      expiresAt,
      user: createdUser,
    });

    expect(result.user).not.toHaveProperty("passwordHash");
    const sessionCall = mockSessionCreate.mock.calls[0];

    expect(sessionCall).toBeDefined();
    expect(sessionCall![0].data).not.toHaveProperty("token");
  });

  it("verifies a dummy hash and rejects an unknown email", async () => {
    mockFindUnique.mockResolvedValue(null);
    mockVerifyPassword.mockResolvedValue(false);

    await expect(
      loginUser({
        email: "unknown@example.com",
        password: validInput.password,
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
    });

    expect(mockVerifyPassword).toHaveBeenCalledWith(
      validInput.password,
      DUMMY_PASSWORD_HASH,
    );

    expect(mockSessionCreate).not.toHaveBeenCalled();
  });

  it("rejects an incorrect password without creating a session", async () => {
    mockFindUnique.mockResolvedValue({
      ...createdUser,
      passwordHash: "$argon2id$stored-hash",
    });
    mockVerifyPassword.mockResolvedValue(false);

    await expect(
      loginUser({
        email: validInput.email,
        password: "incorrect-password",
      }),
    ).rejects.toMatchObject({
      statusCode: 401,
      code: "INVALID_CREDENTIALS",
    });

    expect(mockSessionCreate).not.toHaveBeenCalled();
  });

  it("propagates session creation failures", async () => {
    mockFindUnique.mockResolvedValue({
      ...createdUser,
      passwordHash: "$argon2id$stored-hash",
    });
    mockSessionCreate.mockRejectedValue(new Error("Database unavailable"));

    await expect(
      loginUser({
        email: validInput.email,
        password: validInput.password,
      }),
    ).rejects.toThrow("Database unavailable");
  });
});

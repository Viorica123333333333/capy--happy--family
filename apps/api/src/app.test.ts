import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import express from "express";
import app from "./app.js";
import { AppError } from "./lib/app-error.js";
import { createRateLimiter } from "./middleware/rate-limiter.js";

const {
  mockRegisterUser,
  mockLoginUser,
  mockFindUnique,
  mockUpdateMany,
  mockTransaction,
} = vi.hoisted(() => ({
  mockRegisterUser: vi.fn(),
  mockLoginUser: vi.fn(),
  mockFindUnique: vi.fn(),
  mockUpdateMany: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock("./services/auth.service.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./services/auth.service.js")>();

  return {
    ...actual,
    registerUser: mockRegisterUser,
    loginUser: mockLoginUser,
  };
});

vi.mock("./lib/prisma.js", () => ({
  prisma: {
    session: {
      findUnique: mockFindUnique,
      updateMany: mockUpdateMany,
    },
    $transaction: mockTransaction,
    $queryRaw: vi.fn(),
  },
}));

describe("POST /api/auth/login", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("logs in a user and sets a secure session cookie", async () => {
    mockLoginUser.mockResolvedValue({
      token: "test-session-token",
      expiresAt: new Date("2026-11-07T12:00:00.000Z"),
      user: {
        id: 1,
        email: "capy@example.com",
        name: "Capy Family",
        emailVerifiedAt: null,
        createdAt: new Date("2026-10-28T12:00:00.000Z"),
      },
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
    });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      status: "ok",
      data: {
        user: {
          id: 1,
          email: "capy@example.com",
          name: "Capy Family",
        },
      },
    });

    expect(response.body.data).not.toHaveProperty("token");
    expect(response.body.data.user).not.toHaveProperty("passwordHash");

    const cookie = response.headers["set-cookie"];

    expect(cookie).toBeDefined();
    expect(cookie?.[0]).toContain("capy_session=test-session-token");
    expect(cookie?.[0]).toContain("HttpOnly");
    expect(cookie?.[0]).toContain("SameSite=Lax");
    expect(cookie?.[0]).toContain("Path=/");

    expect(mockLoginUser).toHaveBeenCalledWith({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
    });
  });

  it("rejects invalid credentials", async () => {
    mockLoginUser.mockRejectedValue(
      new AppError("Invalid email or password.", 401, "INVALID_CREDENTIALS"),
    );

    const response = await request(app).post("/api/auth/login").send({
      email: "capy@example.com",
      password: "Wrong-password-2026!",
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
    expect(response.headers["set-cookie"]).toBeUndefined();
  });

  it("rejects invalid login input", async () => {
    const response = await request(app).post("/api/auth/login").send({
      email: "not-an-email",
      password: "",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(mockLoginUser).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("revokes the session and clears the session cookie", async () => {
    mockUpdateMany.mockResolvedValue({ count: 1 });

    const response = await request(app)
      .post("/api/auth/logout")
      .set("Cookie", "capy_session=valid-session-token");

    expect(response.status).toBe(200);
    expect(response.body.status).toBe("ok");
    expect(mockUpdateMany).toHaveBeenCalledWith({
      where: {
        tokenHash: expect.any(String),
        revokedAt: null,
      },
      data: {
        revokedAt: expect.any(Date),
      },
    });

    expect(response.headers["set-cookie"]?.toString()).toContain(
      "capy_session=",
    );
  });

  it("clears the cookie even when no session cookie is present", async () => {
    const response = await request(app).post("/api/auth/logout");

    expect(response.status).toBe(200);
    expect(mockUpdateMany).not.toHaveBeenCalled();
    expect(response.headers["set-cookie"]?.toString()).toContain(
      "capy_session=",
    );
  });
});

describe("GET /api/auth/me", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns the authenticated user's public information", async () => {
    mockFindUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 1,
        email: "capy@example.com",
        name: "Capy Family",
        emailVerifiedAt: null,
        createdAt: new Date("2026-10-28T12:00:00.000Z"),
      },
    });

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", "capy_session=valid-session-token");

    expect(response.status).toBe(200);
    expect(response.body.data.user).toMatchObject({
      id: 1,
      email: "capy@example.com",
      name: "Capy Family",
    });

    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body.data.user).not.toHaveProperty("passwordHash");
  });

  it("rejects requests without a session cookie", async () => {
    const response = await request(app).get("/api/auth/me");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("rejects invalid sessions", async () => {
    mockFindUnique.mockResolvedValue(null);

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", "capy_session=invalid-token");

    expect(response.status).toBe(401);
  });

  it("rejects expired sessions", async () => {
    mockFindUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: new Date(Date.now() - 60_000),
      user: { id: 1, email: "capy@example.com" },
    });

    const response = await request(app)
      .get("/api/auth/me")
      .set("Cookie", "capy_session=expired-token");

    expect(response.status).toBe(401);
  });
});

describe("POST /api/families", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    mockFindUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: new Date(Date.now() + 60_000),
      user: {
        id: 10,
        email: "capy@example.com",
        name: "Capy Family",
        emailVerifiedAt: null,
        createdAt: new Date(),
      },
    });

    mockTransaction.mockImplementation(
      async (callback: (transaction: unknown) => unknown) =>
        callback({
          family: {
            create: vi.fn().mockResolvedValue({
              id: 1,
              name: "The Capy Family",
              description: "Our happy family",
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          },
          familyMember: {
            create: vi.fn().mockResolvedValue({
              id: 1,
              role: "OWNER",
              joinedAt: new Date(),
            }),
          },
        }),
    );
  });

  it("creates a family and assigns the authenticated user as OWNER", async () => {
    const response = await request(app)
      .post("/api/families")
      .set("Cookie", "capy_session=valid-session-token")
      .send({
        name: "The Capy Family",
        description: "Our happy family",
      });

    expect(response.status).toBe(201);
    expect(response.body.status).toBe("ok");
    expect(response.body.data.family.name).toBe("The Capy Family");
    expect(response.body.data.family.membership.role).toBe("OWNER");
    expect(mockTransaction).toHaveBeenCalledOnce();
  });

  it("rejects unauthenticated requests", async () => {
    const response = await request(app).post("/api/families").send({
      name: "The Capy Family",
    });

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("rejects invalid family names", async () => {
    const response = await request(app)
      .post("/api/families")
      .set("Cookie", "capy_session=valid-session-token")
      .send({
        name: "   ",
      });

    expect(response.status).toBe(400);
    expect(mockTransaction).not.toHaveBeenCalled();
  });

  it("rejects unexpected fields", async () => {
    const response = await request(app)
      .post("/api/families")
      .set("Cookie", "capy_session=valid-session-token")
      .send({
        name: "The Capy Family",
        role: "OWNER",
      });

    expect(response.status).toBe(400);
    expect(mockTransaction).not.toHaveBeenCalled();
  });
});

describe("POST /api/auth/register", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a user and returns only public fields", async () => {
    mockRegisterUser.mockResolvedValue({
      id: 1,
      email: "capy@example.com",
      name: "Capy Family",
      emailVerifiedAt: null,
      createdAt: new Date("2026-10-28T12:00:00.000Z"),
    });

    const response = await request(app).post("/api/auth/register").send({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
      name: "Capy Family",
    });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      status: "ok",
      data: {
        user: {
          id: 1,
          email: "capy@example.com",
          name: "Capy Family",
          emailVerifiedAt: null,
        },
      },
    });
    expect(response.body.data.user).not.toHaveProperty("passwordHash");
    expect(response.body.data.user).not.toHaveProperty("password");
    expect(mockRegisterUser).toHaveBeenCalledWith({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
      name: "Capy Family",
    });
  });

  it("rejects invalid registration input", async () => {
    const response = await request(app).post("/api/auth/register").send({
      email: "not-an-email",
      password: "short",
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(mockRegisterUser).not.toHaveBeenCalled();
  });

  it("rejects unexpected fields", async () => {
    const response = await request(app).post("/api/auth/register").send({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
      isAdmin: true,
    });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
    expect(mockRegisterUser).not.toHaveBeenCalled();
  });

  it("returns a controlled error for duplicate email addresses", async () => {
    mockRegisterUser.mockRejectedValue(
      new AppError(
        "An account with this email address already exists.",
        409,
        "EMAIL_ALREADY_REGISTERED",
      ),
    );

    const response = await request(app).post("/api/auth/register").send({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
    });

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe("EMAIL_ALREADY_REGISTERED");
  });

  it("returns a generic error for unexpected failures", async () => {
    mockRegisterUser.mockRejectedValue(
      new Error("Sensitive internal database details"),
    );

    const response = await request(app).post("/api/auth/register").send({
      email: "capy@example.com",
      password: "A-long-and-unique-passphrase-2026!",
    });

    expect(response.status).toBe(500);
    expect(response.body.error).toEqual({
      code: "INTERNAL_SERVER_ERROR",
      message: "An unexpected error occurred.",
    });
    expect(JSON.stringify(response.body)).not.toContain(
      "Sensitive internal database details",
    );
  });
});

describe("POST /api/health/validate", () => {
  it("accepts a valid message", async () => {
    const response = await request(app)
      .post("/api/health/validate")
      .send({ message: "Hello, Capy!" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      status: "ok",
      data: { message: "Hello, Capy!" },
    });
  });

  it("rejects an empty message", async () => {
    const response = await request(app)
      .post("/api/health/validate")
      .send({ message: "" });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a missing message", async () => {
    const response = await request(app).post("/api/health/validate").send({});

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects a message longer than 100 characters", async () => {
    const response = await request(app)
      .post("/api/health/validate")
      .send({ message: "a".repeat(101) });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe("VALIDATION_ERROR");
  });

  it("rejects malformed JSON", async () => {
    const response = await request(app)
      .post("/api/health/validate")
      .set("Content-Type", "application/json")
      .send('{"message":');

    expect(response.status).toBe(400);
    expect(response.body.error).toEqual({
      code: "INVALID_JSON",
      message: "The request body contains invalid JSON.",
    });
  });

  it("rejects JSON bodies larger than 100 KB", async () => {
    const response = await request(app)
      .post("/api/health/validate")
      .send({ message: "a".repeat(101 * 1024) });

    expect(response.status).toBe(413);
  });
});

describe("GET /api/health", () => {
  it("includes Helmet security headers", async () => {
    const response = await request(app).get("/api/health");

    expect(response.status).toBe(200);
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.headers["x-frame-options"]).toBe("SAMEORIGIN");
  });
});

describe("API rate limiting", () => {
  it("returns 429 when the request limit is exceeded", async () => {
    const rateLimitedApp = express();

    rateLimitedApp.use("/api", createRateLimiter({ limit: 2 }));
    rateLimitedApp.get("/api/health", (_request, response) => {
      response.json({ status: "ok" });
    });

    const firstResponse = await request(rateLimitedApp).get("/api/health");
    const secondResponse = await request(rateLimitedApp).get("/api/health");
    const thirdResponse = await request(rateLimitedApp).get("/api/health");

    expect(firstResponse.status).toBe(200);
    expect(secondResponse.status).toBe(200);
    expect(thirdResponse.status).toBe(429);
    expect(thirdResponse.body.error).toEqual({
      code: "RATE_LIMIT_EXCEEDED",
      message: "Too many requests. Please try again later.",
    });
  });
});

describe("CORS configuration", () => {
  it("allows the configured frontend origin", async () => {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "http://localhost:5173");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
  });

  it("does not grant CORS access to an unapproved origin", async () => {
    const response = await request(app)
      .get("/api/health")
      .set("Origin", "https://untrusted.example");

    expect(response.status).toBe(200);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });

  it("handles preflight requests", async () => {
    const response = await request(app)
      .options("/api/health")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173",
    );
    expect(response.headers["access-control-allow-methods"]).toContain("POST");
  });
});

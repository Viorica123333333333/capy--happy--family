import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";
import express from "express";
import cookieParser from "cookie-parser";

const { mockFindUnique } = vi.hoisted(() => ({
  mockFindUnique: vi.fn(),
}));

vi.mock("../lib/prisma.js", () => ({
  prisma: {
    session: {
      findUnique: mockFindUnique,
    },
  },
}));

import { requireAuth } from "./require-auth.js";

function createTestApp() {
  const app = express();

  app.use(cookieParser());

  app.get("/protected", requireAuth, (req, res) => {
    res.status(200).json({ user: req.user });
  });

  app.use(
    (
      _error: unknown,
      _request: express.Request,
      response: express.Response,
      _next: express.NextFunction,
    ) => {
      response.status(401).json({
        error: { code: "UNAUTHORIZED" },
      });
    },
  );

  return app;
}

describe("requireAuth middleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("rejects requests without a session cookie", async () => {
    const response = await request(createTestApp()).get("/protected");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
    expect(mockFindUnique).not.toHaveBeenCalled();
  });

  it("rejects invalid session tokens", async () => {
    mockFindUnique.mockResolvedValue(null);

    const response = await request(createTestApp())
      .get("/protected")
      .set("Cookie", "capy_session=invalid-token");

    expect(response.status).toBe(401);
    expect(response.body.error.code).toBe("UNAUTHORIZED");
  });

  it("rejects expired sessions", async () => {
    mockFindUnique.mockResolvedValue({
      revokedAt: null,
      expiresAt: new Date(Date.now() - 60_000),
      user: { id: 1, email: "capy@example.com" },
    });

    const response = await request(createTestApp())
      .get("/protected")
      .set("Cookie", "capy_session=expired-token");

    expect(response.status).toBe(401);
  });

  it("rejects revoked sessions", async () => {
    mockFindUnique.mockResolvedValue({
      revokedAt: new Date(),
      expiresAt: new Date(Date.now() + 60_000),
      user: { id: 1, email: "capy@example.com" },
    });

    const response = await request(createTestApp())
      .get("/protected")
      .set("Cookie", "capy_session=revoked-token");

    expect(response.status).toBe(401);
  });

  it("allows valid sessions and attaches the user to the request", async () => {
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

    const response = await request(createTestApp())
      .get("/protected")
      .set("Cookie", "capy_session=valid-session-token");

    expect(response.status).toBe(200);
    expect(response.body.user).toMatchObject({
      id: 1,
      email: "capy@example.com",
      name: "Capy Family",
    });

    expect(mockFindUnique).toHaveBeenCalledOnce();
  });
});

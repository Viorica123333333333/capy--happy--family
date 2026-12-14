import express from "express";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import cors from "cors";

import { prisma } from "./lib/prisma.js";
import { env } from "./config/env.js";
import { validateBody } from "./middleware/validate-body.js";
import { errorHandler } from "./middleware/error-handler.js";
import { apiRateLimiter } from "./middleware/rate-limiter.js";
import { healthCheckSchema } from "./schemas/health-check.schema.js";
import { registerSchema } from "./schemas/register.schema.js";
import {
  registerUser,
  loginUser,
  logoutUser,
} from "./services/auth.service.js";

import { loginSchema } from "./schemas/login.schema.js";

import { SESSION_DURATION_MS } from "./lib/session.js";
import { requireAuth } from "./middleware/require-auth.js";
import { familySchema } from "./schemas/family.schema.js";
import { createFamily } from "./services/family.service.js";

const app = express();

app.use(helmet());

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || origin === env.FRONTEND_ORIGIN) {
        callback(null, true);
        return;
      }

      callback(null, false);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
  }),
);

app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());
app.use("/api", apiRateLimiter);

app.post(
  "/api/auth/register",
  validateBody(registerSchema),
  async (request, response, next) => {
    try {
      const user = await registerUser(request.body);

      response.status(201).json({
        status: "ok",
        data: { user },
      });
    } catch (error) {
      next(error);
    }
  },
);
app.post(
  "/api/auth/login",
  validateBody(loginSchema),
  async (request, response, next) => {
    try {
      const result = await loginUser(request.body);

      response.cookie("capy_session", result.token, {
        httpOnly: true,
        secure: process.env["NODE_ENV"] === "production",
        sameSite: process.env["NODE_ENV"] === "production" ? "none" : "lax",
        path: "/",
        maxAge: SESSION_DURATION_MS,
      });

      response.status(200).json({
        status: "ok",
        data: {
          user: result.user,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);
app.get("/api/auth/me", requireAuth, (request, response) => {
  if (!request.user) {
    response.status(401).json({
      status: "error",
      error: {
        code: "UNAUTHORIZED",
        message: "Authentication required.",
      },
    });
    return;
  }

  response.setHeader("Cache-Control", "no-store");

  response.status(200).json({
    status: "ok",
    data: {
      user: request.user,
    },
  });
});

app.post(
  "/api/families",
  requireAuth,
  validateBody(familySchema),
  async (request, response, next) => {
    try {
      if (!request.user) {
        response.status(401).json({
          status: "error",
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required.",
          },
        });
        return;
      }

      const family = await createFamily(request.user.id, request.body);

      response.status(201).json({
        status: "ok",
        data: {
          family,
        },
      });
    } catch (error) {
      next(error);
    }
  },
);

app.post("/api/auth/logout", async (request, response, next) => {
  try {
    const token = request.cookies?.capy_session;

    if (typeof token === "string") {
      await logoutUser(token);
    }

    response.clearCookie("capy_session", {
      httpOnly: true,
      secure: process.env["NODE_ENV"] === "production",
      sameSite: process.env["NODE_ENV"] === "production" ? "none" : "lax",
      path: "/",
    });

    response.status(200).json({
      status: "ok",
      message: "Logged out successfully.",
    });
  } catch (error) {
    next(error);
  }
});

app.get("/api/health", (_request, response) => {
  response.json({
    status: "ok",
  });
});

app.get("/api/health/db", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;

    response.json({
      status: "ok",
      database: "connected",
    });
  } catch (error) {
    console.error("Database health check failed:", error);

    response.status(503).json({
      status: "error",
      database: "disconnected",
    });
  }
});

app.post(
  "/api/health/validate",
  validateBody(healthCheckSchema),
  (request, response) => {
    response.json({
      status: "ok",
      data: request.body,
    });
  },
);

app.use(errorHandler);

export default app;

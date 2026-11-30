import type { Request, Response, NextFunction } from "express";

import { hashSessionToken } from "../lib/session.js";
import { prisma } from "../lib/prisma.js";
import { AppError } from "../lib/app-error.js";

export async function requireAuth(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = request.cookies?.capy_session;

    if (!token || typeof token !== "string") {
      throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
    }

    const session = await prisma.session.findUnique({
      where: {
        tokenHash: hashSessionToken(token),
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            emailVerifiedAt: true,
            createdAt: true,
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt !== null ||
      session.expiresAt <= new Date()
    ) {
      throw new AppError("Authentication required.", 401, "UNAUTHORIZED");
    }

    request.user = session.user;

    next();
  } catch (error) {
    next(error);
  }
}

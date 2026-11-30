export {};

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        email: string;
        name: string | null;
        emailVerifiedAt: Date | null;
        createdAt: Date;
      };
    }
  }
}

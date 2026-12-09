import type { Role } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      auth?: {
        sessionId: string;
        user: {
          id: string;
          email: string;
          displayName: string;
          role: Role;
          isActive: boolean;
        };
      };
    }
  }
}
export {};

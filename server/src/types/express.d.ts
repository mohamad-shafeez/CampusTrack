import type { User } from '@prisma/client';

declare global {
  namespace Express {
    interface Request {
      authUser?: User;
      sessionId?: string;
      csrfToken?: string;
    }
  }
}

export {};

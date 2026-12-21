import type { PublicUser } from '../modules/auth/service';

declare global {
  namespace Express {
    interface Request {
      /** Set by requireAuth after the user is re-loaded from the database. */
      user?: PublicUser;
    }
  }
}

export {};

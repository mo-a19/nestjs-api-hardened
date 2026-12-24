import { UserRole } from 'generated/prisma/enums';

export interface JwtPayload {
  sub: string;
  /** The session. When it is gone, the token stops working at once. */
  sid: string;
}

/** What the routes know about the person who calls them. */
export interface SignedInUser {
  id: string;
  sessionId: string;
  role: UserRole;
}

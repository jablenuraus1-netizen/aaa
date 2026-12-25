import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../utils/jwt';
import { prisma } from '../utils/prisma';
import { fail } from '../utils/response';

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

/**
 * Authentication is fail-closed. Each request also checks the current account
 * state and roles so disabled users and revoked permissions take effect
 * immediately rather than waiting for an access token to expire.
 */
export const authenticate = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    return fail(res, 'Authentication required', 401);
  }

  const token = authorization.slice('Bearer '.length).trim();
  if (!token) {
    return fail(res, 'Authentication required', 401);
  }

  let tokenPayload: TokenPayload;
  try {
    tokenPayload = verifyAccessToken(token);
  } catch {
    return fail(res, 'Invalid or expired session. Please sign in again.', 401);
  }

  try {
    const user = await prisma.user.findUnique({
      where: { id: tokenPayload.userId },
      include: { userRoles: { include: { role: true } } },
    });

    if (!user || !user.isActive || user.deletedAt) {
      return fail(res, 'This account is inactive or no longer exists.', 401);
    }

    req.user = {
      userId: user.id,
      email: user.email,
      roles: user.userRoles.map((userRole) => userRole.role.name),
    };
    return next();
  } catch {
    return fail(res, 'Authentication service is temporarily unavailable.', 503);
  }
};

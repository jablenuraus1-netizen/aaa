import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken, TokenPayload } from '../utils/jwt';
import { fail } from '../utils/response';

export interface AuthRequest extends Request {
  user?: TokenPayload;
}

/**
 * Authentication is fail-closed: no token, an expired token, or an invalid
 * token must never create an implicit demo/admin session.
 */
export const authenticate = (req: AuthRequest, res: Response, next: NextFunction) => {
  const authorization = req.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) {
    return fail(res, 'Authentication required', 401);
  }

  const token = authorization.slice('Bearer '.length).trim();
  if (!token) {
    return fail(res, 'Authentication required', 401);
  }

  try {
    req.user = verifyAccessToken(token);
    return next();
  } catch {
    return fail(res, 'Invalid or expired session. Please sign in again.', 401);
  }
};

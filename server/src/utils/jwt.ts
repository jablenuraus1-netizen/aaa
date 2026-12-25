import jwt from 'jsonwebtoken';

function getSecret(name: 'JWT_SECRET' | 'JWT_REFRESH_SECRET'): string {
  const secret = process.env[name];
  if (!secret || secret.length < 32) {
    throw new Error(`${name} must be configured with at least 32 characters`);
  }
  return secret;
}

export interface TokenPayload {
  userId: string;
  email: string;
  roles: string[];
}

export const signAccessToken = (payload: TokenPayload) =>
  jwt.sign(payload, getSecret('JWT_SECRET'), { expiresIn: '24h' });

export const signRefreshToken = (payload: TokenPayload) =>
  jwt.sign(payload, getSecret('JWT_REFRESH_SECRET'), { expiresIn: '7d' });

export const verifyAccessToken = (token: string): TokenPayload =>
  jwt.verify(token, getSecret('JWT_SECRET')) as TokenPayload;

export const verifyRefreshToken = (token: string): TokenPayload =>
  jwt.verify(token, getSecret('JWT_REFRESH_SECRET')) as TokenPayload;

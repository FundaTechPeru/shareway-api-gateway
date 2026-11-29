import type {RequestHandler} from 'express';
import jwt from 'jsonwebtoken';
import {sendError} from '../http-errors.js';

/** User described by a valid access token. */
export interface AuthenticatedUser {
  id: string;
  email?: string;
  role: string;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Locals {
      user?: AuthenticatedUser;
    }
  }
}

const PUBLIC_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  // Pre-session flows of Driver Management: the caller has no token yet. The service keeps all of
  // /api/v1/auth/** public, so these must pass the gateway without one too.
  '/api/v1/auth/email/verify',
  '/api/v1/auth/2fa/verify',
  '/api/v1/auth/challenges/resend',
  '/health',
  '/docs',
  '/swagger-ui.html',
]);
const PUBLIC_PREFIXES = ['/docs/', '/v3/api-docs', '/swagger-ui/'];

/** Paths that answer without a token: the public auth flows, health and documentation. */
export function isPublicPath(path: string): boolean {
  return (
    PUBLIC_PATHS.has(path) ||
    PUBLIC_PREFIXES.some(prefix => path.startsWith(prefix))
  );
}

/**
 * Validates the HS256 access token issued by Driver Management with the same JWT_SECRET. The
 * token must carry a subject, a role and an expiry; one without `exp` would never expire, so it is
 * rejected. The Authorization header is left untouched so the upstream service validates it again.
 * A CORS preflight is already answered by the CORS middleware before this point; a bare OPTIONS
 * without a token is still let through so the upstream can answer it.
 */
export function authenticate(secret: string): RequestHandler {
  return (req, res, next) => {
    if (req.method === 'OPTIONS' || isPublicPath(req.path)) {
      next();
      return;
    }
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) {
      sendError(
        req,
        res,
        401,
        'Authentication is required to access this resource',
      );
      return;
    }
    try {
      const claims = jwt.verify(header.slice('Bearer '.length).trim(), secret, {
        algorithms: ['HS256'],
      });
      if (
        typeof claims === 'string' ||
        !claims.sub ||
        typeof claims.role !== 'string' ||
        typeof claims.exp !== 'number'
      ) {
        throw new Error('The token misses the subject, the role or the expiry');
      }
      res.locals.user = {
        id: claims.sub,
        email: typeof claims.email === 'string' ? claims.email : undefined,
        role: claims.role,
      };
      next();
    } catch {
      sendError(req, res, 401, 'Invalid or expired token');
    }
  };
}

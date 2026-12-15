import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.config.js';
import { UnauthorizedError, ForbiddenError } from '../utils/errors.js';
import { prisma } from '../repositories/prisma.client.js';

export interface UserPayload {
  id: string;
  email: string;
  name: string;
  role: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: UserPayload;
    }
  }
}

export function authenticate(req: Request, res: Response, next: NextFunction): void {
  try {
    let token: string | undefined;

    if (req.cookies && req.cookies.lifelink_token) {
      token = req.cookies.lifelink_token;
    } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (!token) {
      throw new UnauthorizedError('Authentication token missing. Please sign in.');
    }

    const decoded = jwt.verify(token, env.JWT_SECRET) as UserPayload;
    req.user = decoded;

    // Fetch the current role from the database to ensure role changes
    // (e.g. admin promoting a user) are immediately effective.
    prisma.user.findUnique({ where: { id: decoded.id }, select: { role: true } })
      .then((dbUser) => {
        if (dbUser) {
          req.user!.role = dbUser.role;
        }
        next();
      })
      .catch(() => {
        // DB lookup failure — use JWT role as fallback
        next();
      });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      next(new UnauthorizedError('Invalid or expired authentication token.'));
    } else {
      next(error);
    }
  }
}

/**
 * Attaches req.user if a valid token is present, but does NOT fail when missing.
 * Use on public routes that behave differently for authenticated vs anonymous users
 * (e.g. emergency reporting — records reporterId when logged in, allows submission otherwise).
 */
export function optionalAuth(req: Request, _res: Response, next: NextFunction): void {
  try {
    let token: string | undefined;

    if (req.cookies && req.cookies.lifelink_token) {
      token = req.cookies.lifelink_token;
    } else if (req.headers.authorization && req.headers.authorization.startsWith('Bearer ')) {
      token = req.headers.authorization.split(' ')[1];
    }

    if (token) {
      const decoded = jwt.verify(token, env.JWT_SECRET) as UserPayload;
      req.user = decoded;
    }
    // Always proceed — no token is fine
    next();
  } catch {
    // Invalid token → proceed as anonymous (don't fail)
    next();
  }
}

export function requireRole(...allowedRoles: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required.'));
    }

    if (!allowedRoles.includes(req.user.role)) {
      return next(new ForbiddenError(`Access denied. Role '${req.user.role}' is unauthorized for this action.`));
    }

    next();
  };
}

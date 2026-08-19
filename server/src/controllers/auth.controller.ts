import type { Request, Response, NextFunction } from 'express';
import { AuthService } from '../services/auth.service.js';

const COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  maxAge: 7 * 24 * 60 * 60 * 1000, // 7 days
};

export class AuthController {
  static async register(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.register(req.body, req.ip);
      res.cookie('lifelink_token', result.token, COOKIE_OPTIONS);
      res.status(201).json({
        status: 'success',
        message: 'Account created successfully.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await AuthService.login(req.body, req.ip);
      res.cookie('lifelink_token', result.token, COOKIE_OPTIONS);
      res.status(200).json({
        status: 'success',
        message: 'Signed in successfully.',
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  static async logout(req: Request, res: Response): Promise<void> {
    res.clearCookie('lifelink_token', COOKIE_OPTIONS);
    res.status(200).json({
      status: 'success',
      message: 'Signed out successfully.',
    });
  }

  static async me(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        res.status(401).json({ status: 'error', message: 'Not authenticated' });
        return;
      }
      const profile = await AuthService.getProfile(req.user.id);
      res.status(200).json({
        status: 'success',
        data: { user: profile },
      });
    } catch (error) {
      next(error);
    }
  }
}

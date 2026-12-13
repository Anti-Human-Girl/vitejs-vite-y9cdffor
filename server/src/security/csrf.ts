import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const CSRF_HEADER = 'x-csrf-token';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Every request that changes something (POST/PUT/PATCH/DELETE) from a logged-in
 * session must carry the session's CSRF token in the X-CSRF-Token header.
 * Another website cannot read that token, so it cannot forge requests.
 * (The login request itself is exempt: there is no session yet.)
 */
export function requireCsrf(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method) || !req.session) {
    next();
    return;
  }
  const sent = req.get(CSRF_HEADER) ?? '';
  const expected = req.session.csrfToken;
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    res.status(403).json({ ok: false, message: 'This request was blocked for your safety. Please refresh the page and try again.' });
    return;
  }
  next();
}

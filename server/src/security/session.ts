import crypto from 'node:crypto';
import type { CookieOptions, NextFunction, Request, Response } from 'express';
import type { DB } from '../db/database.js';

export const SESSION_COOKIE = 'oo_session';
const IDLE_MS = 2 * 60 * 60 * 1000; // logged out after 2 hours of no activity
const ABSOLUTE_MS = 12 * 60 * 60 * 1000; // always logged out after 12 hours

export type SessionInfo = { architectId: number; username: string; csrfToken: string };

declare module 'express-serve-static-core' {
  interface Request {
    session?: SessionInfo;
  }
}

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

export function cookieOptions(secure: boolean): CookieOptions {
  return { httpOnly: true, secure, sameSite: 'strict', signed: true, path: '/', maxAge: ABSOLUTE_MS };
}

/** Creates a brand-new session (always a new id, which prevents session-fixation attacks). */
export function createSession(db: DB, architectId: number, ip: string, userAgent: string): { sessionId: string; csrfToken: string } {
  const sessionId = crypto.randomBytes(32).toString('base64url');
  const csrfToken = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare(
    `INSERT INTO sessions (id_hash, architect_id, csrf_token, ip, user_agent, created_at, last_seen_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(sha256(sessionId), architectId, csrfToken, ip, userAgent.slice(0, 300), now, now, now + ABSOLUTE_MS);
  return { sessionId, csrfToken };
}

export function destroySession(db: DB, sessionId: string): void {
  db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(sha256(sessionId));
}

export function purgeExpiredSessions(db: DB): void {
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at < ? OR last_seen_at < ?').run(now, now - IDLE_MS);
}

/** Reads the signed cookie and, if valid and not expired, attaches req.session. */
export function loadSession(db: DB) {
  const find = db.prepare(
    `SELECT s.architect_id, s.csrf_token, s.last_seen_at, s.expires_at, a.username
       FROM sessions s JOIN architect a ON a.id = s.architect_id
      WHERE s.id_hash = ?`,
  );
  const touch = db.prepare('UPDATE sessions SET last_seen_at = ? WHERE id_hash = ?');
  return (req: Request, _res: Response, next: NextFunction) => {
    const raw = req.signedCookies?.[SESSION_COOKIE];
    if (typeof raw === 'string' && raw.length > 20) {
      const idHash = sha256(raw);
      const row = find.get(idHash) as
        | { architect_id: number; csrf_token: string; last_seen_at: number; expires_at: number; username: string }
        | undefined;
      const now = Date.now();
      if (row && row.expires_at > now && now - row.last_seen_at < IDLE_MS) {
        touch.run(now, idHash);
        req.session = { architectId: row.architect_id, username: row.username, csrfToken: row.csrf_token };
      } else if (row) {
        db.prepare('DELETE FROM sessions WHERE id_hash = ?').run(idHash);
      }
    }
    next();
  };
}

/** Blocks the request unless the Architect is logged in. */
export function requireArchitect(req: Request, res: Response, next: NextFunction): void {
  if (!req.session) {
    res.status(401).json({ ok: false, message: 'Please log in to continue.' });
    return;
  }
  next();
}

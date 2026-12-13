import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import type { DB } from '../db/database.js';
import { audit } from '../security/auditLog.js';
import { attemptKeys, clearFailures, lockedMinutesLeft, recordFailure } from '../security/lockout.js';
import { getDecoyHash, verifyPassword } from '../security/password.js';
import { SESSION_COOKIE, cookieOptions, createSession, destroySession, requireArchitect } from '../security/session.js';

const loginBody = z
  .object({
    username: z.string().trim().min(1).max(100),
    password: z.string().min(1).max(256),
  })
  .strict();

const GENERIC_FAIL = 'That username and password don\'t match. Please try again.';

export function authRoutes(db: DB, opts: { cookieSecure: boolean }): Router {
  const router = Router();

  // Extra-tight rate limit on the login door, on top of the per-account lockout.
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { ok: false, message: 'Too many login attempts from this connection. Please wait 15 minutes.' },
  });

  router.post('/login', loginLimiter, async (req, res) => {
    const parsed = loginBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ ok: false, message: 'Please enter both your username and password.' });
      return;
    }
    const { username, password } = parsed.data;
    const ip = req.ip ?? 'unknown';
    const keys = attemptKeys(username, ip);

    const lockedFor = lockedMinutesLeft(db, keys);
    if (lockedFor !== null) {
      audit(db, { actor: 'anonymous', category: 'security', action: 'login.blocked_locked', summary: `Login attempt blocked: account is temporarily locked (${lockedFor} min left).`, detail: { username, ip } });
      res.status(429).json({ ok: false, message: `For your safety, login is paused after several wrong passwords. Please try again in about ${lockedFor} minute${lockedFor === 1 ? '' : 's'}.` });
      return;
    }

    const row = db.prepare('SELECT id, username, password_hash FROM architect WHERE username = ?').get(username) as
      | { id: number; username: string; password_hash: string }
      | undefined;
    // Always run a real hash check, even for unknown usernames, so timing reveals nothing.
    const ok = await verifyPassword(row?.password_hash ?? (await getDecoyHash()), password);

    if (!row || !ok) {
      const nowLocked = recordFailure(db, keys);
      audit(db, {
        actor: 'anonymous',
        category: 'security',
        action: nowLocked ? 'login.locked' : 'login.failed',
        summary: nowLocked ? 'Too many wrong passwords: login locked for 15 minutes.' : 'A login attempt used the wrong username or password.',
        detail: { username, ip },
      });
      res.status(401).json({ ok: false, message: nowLocked ? 'Too many wrong passwords. For your safety, login is paused for 15 minutes.' : GENERIC_FAIL });
      return;
    }

    clearFailures(db, keys);
    const { sessionId, csrfToken } = createSession(db, row.id, ip, req.get('user-agent') ?? '');
    res.cookie(SESSION_COOKIE, sessionId, cookieOptions(opts.cookieSecure));
    audit(db, { actor: 'architect', category: 'auth', action: 'login.success', summary: `${row.username} logged in.`, detail: { ip } });
    res.json({ ok: true, username: row.username, csrfToken });
  });

  router.post('/logout', requireArchitect, (req, res) => {
    const raw = req.signedCookies?.[SESSION_COOKIE];
    if (typeof raw === 'string') destroySession(db, raw);
    res.clearCookie(SESSION_COOKIE, { ...cookieOptions(opts.cookieSecure), maxAge: undefined });
    audit(db, { actor: 'architect', category: 'auth', action: 'logout', summary: `${req.session?.username ?? 'Architect'} logged out.` });
    res.json({ ok: true, message: 'You are logged out.' });
  });

  router.get('/me', requireArchitect, (req, res) => {
    res.json({ ok: true, username: req.session!.username, csrfToken: req.session!.csrfToken });
  });

  return router;
}

import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type NextFunction, type Request, type Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { ServerConfig } from './config/env.js';
import type { DB } from './db/database.js';
import { authRoutes } from './routes/auth.routes.js';
import { healthRoutes } from './routes/health.routes.js';
import { shopifyRoutes } from './routes/shopify.routes.js';
import { audit } from './security/auditLog.js';
import { requireCsrf } from './security/csrf.js';
import { loadSession } from './security/session.js';
import { explain } from './util/plainErrors.js';

export function createApp(db: DB, config: ServerConfig) {
  const app = express();

  app.disable('x-powered-by');
  // Trust exactly one proxy hop in production (Railway/Render), so req.ip is the real visitor.
  app.set('trust proxy', config.NODE_ENV === 'production' ? 1 : false);

  app.use(
    helmet({
      contentSecurityPolicy: {
        useDefaults: false,
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'"],
          imgSrc: ["'self'", 'data:', 'https://cdn.shopify.com'],
          fontSrc: ["'self'"],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'none'"],
          upgradeInsecureRequests: config.NODE_ENV === 'production' ? [] : null,
        },
      },
      crossOriginEmbedderPolicy: true,
      frameguard: { action: 'deny' },
      referrerPolicy: { policy: 'no-referrer' },
      strictTransportSecurity: config.NODE_ENV === 'production' ? { maxAge: 31_536_000, includeSubDomains: true } : false,
    }),
  );

  // Only the Architect's own dashboard address may call this API from a browser.
  app.use(
    cors({
      origin: (origin, cb) => cb(null, !origin || origin === config.APP_ORIGIN),
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
      maxAge: 600,
    }),
  );

  app.use(rateLimit({ windowMs: 15 * 60 * 1000, limit: 300, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { ok: false, message: 'Too many requests. Please slow down and try again in a few minutes.' } }));

  app.use(express.json({ limit: '100kb', strict: true }));
  app.use(cookieParser(config.SESSION_SECRET));
  app.use(loadSession(db));
  app.use(requireCsrf);

  app.use('/api/health', healthRoutes(db, config));
  app.use('/api/auth', authRoutes(db, { cookieSecure: config.COOKIE_SECURE }));
  app.use('/api/shopify', shopifyRoutes(db));

  app.use((_req, res) => {
    res.status(404).json({ ok: false, message: 'That page does not exist.' });
  });

  // Last line of defence: never leak stack traces or secrets to the browser.
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if ((err as { type?: string })?.type === 'entity.parse.failed') {
      res.status(400).json({ ok: false, message: 'The request was not formatted correctly.' });
      return;
    }
    if ((err as { type?: string })?.type === 'entity.too.large') {
      res.status(413).json({ ok: false, message: 'That request was too large.' });
      return;
    }
    const plain = explain(err);
    try {
      audit(db, { actor: req.session ? 'architect' : 'anonymous', category: 'system', action: 'error.unhandled', summary: plain.title, detail: { path: req.path, technical: plain.technical } });
    } catch {
      /* never let logging failures crash the error handler */
    }
    res.status(500).json({ ok: false, ...plain });
  });

  return app;
}

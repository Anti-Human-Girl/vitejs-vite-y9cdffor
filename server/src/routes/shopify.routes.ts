import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { loadShopifyConfig } from '../config/env.js';
import type { DB } from '../db/database.js';
import { audit } from '../security/auditLog.js';
import { requireArchitect } from '../security/session.js';
import { runConnectionTest } from '../shopify/policies.js';
import { explain } from '../util/plainErrors.js';

export function shopifyRoutes(db: DB): Router {
  const router = Router();
  router.use(requireArchitect);

  const testLimiter = rateLimit({ windowMs: 60_000, limit: 6, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { ok: false, message: 'Please wait a minute before running the connection test again.' } });

  /** Read-only live test: store basics + existing policies. Changes nothing in Shopify. */
  router.get('/connection-test', testLimiter, async (_req, res) => {
    try {
      const config = loadShopifyConfig();
      const result = await runConnectionTest(db, config, 'architect');
      res.json({ ok: true, result });
    } catch (err) {
      const plain = explain(err);
      audit(db, { actor: 'architect', category: 'shopify', action: 'connection_test.failed', summary: plain.whatHappened.split('\n')[0] ?? plain.title, detail: { technical: plain.technical } });
      res.status(502).json({ ok: false, ...plain });
    }
  });

  return router;
}

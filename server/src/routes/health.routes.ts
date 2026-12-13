import { Router } from 'express';
import type { ServerConfig } from '../config/env.js';
import { loadShopifyConfig } from '../config/env.js';
import type { DB } from '../db/database.js';
import { verifyAuditChain } from '../security/auditLog.js';
import { requireArchitect } from '../security/session.js';

type Check = { name: string; ok: boolean; detail: string };

export function healthRoutes(db: DB, config: ServerConfig): Router {
  const router = Router();

  /** Public: says only "the server is up". Reveals nothing else. */
  router.get('/', (_req, res) => {
    res.json({ ok: true, status: 'Oak & Outlay agent server is running.' });
  });

  /** Logged-in only: the Security Health checklist (shown in the dashboard in Phase 3). */
  router.get('/security', requireArchitect, (_req, res) => {
    const checks: Check[] = [];

    const chain = verifyAuditChain(db);
    checks.push(
      chain.ok
        ? { name: 'Activity log is untampered', ok: true, detail: `All ${chain.entries} entries check out.` }
        : { name: 'Activity log is untampered', ok: false, detail: `Entry #${chain.brokenAtId} was changed or removed. Treat this as a security alert.` },
    );

    checks.push({
      name: 'Login cookie is locked down',
      ok: config.COOKIE_SECURE,
      detail: config.COOKIE_SECURE ? 'Cookie is HttpOnly, Secure and SameSite=Strict.' : 'COOKIE_SECURE is off. Fine for testing on your own computer, but turn it on before going live.',
    });

    checks.push({
      name: 'Session signing key is strong',
      ok: config.SESSION_SECRET.length >= 48,
      detail: config.SESSION_SECRET.length >= 48 ? 'Long random key in place.' : 'SESSION_SECRET is on the short side. Run "npm run make:secret" for a stronger one.',
    });

    checks.push({
      name: 'Dashboard address is restricted',
      ok: config.NODE_ENV !== 'production' || config.APP_ORIGIN.startsWith('https://'),
      detail: `Only ${config.APP_ORIGIN} may talk to this server.`,
    });

    let shopifyDetail = 'Shopify keys are filled in.';
    let shopifyOk = true;
    try {
      const s = loadShopifyConfig();
      shopifyDetail = s.auth.mode === 'client_credentials'
        ? 'Using Dev Dashboard Client ID / Secret (keys refresh automatically every 24 hours).'
        : 'Using an older fixed access token. Consider moving to the Dev Dashboard method.';
    } catch {
      shopifyOk = false;
      shopifyDetail = 'Shopify keys are missing or incomplete in server/.env.';
    }
    checks.push({ name: 'Shopify keys configured', ok: shopifyOk, detail: shopifyDetail });

    const paused = (db.prepare("SELECT value FROM settings WHERE setting_key = 'autonomy_paused'").get() as { value: string } | undefined)?.value === 'true';
    checks.push({ name: 'Autonomy switch', ok: true, detail: paused ? 'PAUSED. The agent will not run anything on its own.' : 'ON. Scheduled audits may run (all changes still need your YES).' });

    const recentFailures = (db
      .prepare("SELECT COUNT(*) AS n FROM audit_log WHERE action IN ('login.failed','login.locked') AND ts > ?")
      .get(new Date(Date.now() - 24 * 3600_000).toISOString()) as { n: number }).n;
    checks.push({
      name: 'Failed logins (last 24 hours)',
      ok: recentFailures < 5,
      detail: recentFailures === 0 ? 'None.' : `${recentFailures} wrong-password attempt${recentFailures === 1 ? '' : 's'}.`,
    });

    res.json({ ok: true, overall: checks.every((c) => c.ok) ? 'healthy' : 'needs_attention', checks });
  });

  return router;
}

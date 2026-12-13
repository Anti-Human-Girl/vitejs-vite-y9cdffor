import crypto from 'node:crypto';
import type { DB } from '../db/database.js';
import { redact, redactString } from './redact.js';

export type AuditCategory = 'auth' | 'security' | 'shopify' | 'policy' | 'system' | 'memory' | 'approval' | 'tool';

export type AuditEntry = {
  actor: string; // 'architect' | 'agent' | 'system' | 'cli' | 'anonymous'
  category: AuditCategory;
  action: string; // short machine name, e.g. "login.success"
  summary: string; // one plain-English sentence for the Activity Log
  detail?: unknown;
};

const GENESIS = '0'.repeat(64);

function rowHash(prevHash: string, ts: string, e: Omit<AuditEntry, 'detail'> & { detailJson: string }): string {
  return crypto
    .createHash('sha256')
    .update([prevHash, ts, e.actor, e.category, e.action, e.summary, e.detailJson].join('\u001f'))
    .digest('hex');
}

/** Appends one entry to the tamper-evident activity log. Secrets are stripped first. */
export function audit(db: DB, entry: AuditEntry): void {
  const ts = new Date().toISOString();
  const detailJson = JSON.stringify(redact(entry.detail ?? {}));
  const summary = redactString(entry.summary).slice(0, 500);
  db.transaction(() => {
    const last = db.prepare('SELECT hash FROM audit_log ORDER BY id DESC LIMIT 1').get() as { hash: string } | undefined;
    const prevHash = last?.hash ?? GENESIS;
    const hash = rowHash(prevHash, ts, { ...entry, summary, detailJson });
    db.prepare(
      `INSERT INTO audit_log (ts, actor, category, action, summary, detail_json, prev_hash, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(ts, entry.actor, entry.category, entry.action, summary, detailJson, prevHash, hash);
  }).immediate();
}

/** Re-checks every link in the chain. Returns where it broke, if anywhere. */
export function verifyAuditChain(db: DB): { ok: true; entries: number } | { ok: false; brokenAtId: number; entries: number } {
  const rows = db
    .prepare('SELECT id, ts, actor, category, action, summary, detail_json, prev_hash, hash FROM audit_log ORDER BY id ASC')
    .all() as Array<{
    id: number; ts: string; actor: string; category: AuditCategory; action: string;
    summary: string; detail_json: string; prev_hash: string; hash: string;
  }>;
  let prev = GENESIS;
  for (const r of rows) {
    const expected = rowHash(prev, r.ts, {
      actor: r.actor, category: r.category, action: r.action, summary: r.summary, detailJson: r.detail_json,
    });
    if (r.prev_hash !== prev || r.hash !== expected) return { ok: false, brokenAtId: r.id, entries: rows.length };
    prev = r.hash;
  }
  return { ok: true, entries: rows.length };
}

import crypto from 'node:crypto';
import type { ShopifyConfig } from '../config/env.js';
import type { DB } from '../db/database.js';
import { audit } from '../security/auditLog.js';
import { shopifyGraphQL } from './client.js';
import {
  SHOP_OVERVIEW_QUERY,
  SHOP_POLICIES_QUERY,
  type ShopOverviewData,
  type ShopPoliciesData,
  type ShopPolicyType,
} from './queries.js';

/** The policies a US digital-download store should publish, in plain-English names. */
export const EXPECTED_POLICIES: ReadonlyArray<{ type: ShopPolicyType; name: string; why: string }> = [
  { type: 'REFUND_POLICY', name: 'Refund Policy', why: 'Customers (and Shopify Payments, in a chargeback) need to see your rules for digital downloads before they buy.' },
  { type: 'PRIVACY_POLICY', name: 'Privacy Policy', why: 'Required by law in many places (including California and Texas privacy rules, and GDPR for EU/UK buyers).' },
  { type: 'TERMS_OF_SERVICE', name: 'Terms of Service', why: 'Sets out the license (personal use only) and the rules for using your store and files.' },
  { type: 'SHIPPING_POLICY', name: 'Shipping / Delivery Policy', why: 'For digital goods this explains instant email/download delivery, which helps prevent "item not received" disputes.' },
  { type: 'CONTACT_INFORMATION', name: 'Contact Information', why: 'Shopify and consumer-protection rules expect a clear way to reach you (hello@oakandoutlay.com).' },
];

export type PolicyStatus = 'published' | 'empty' | 'missing';

export type PolicyReport = {
  type: ShopPolicyType;
  name: string;
  status: PolicyStatus;
  why: string;
  title?: string;
  url?: string;
  wordCount?: number;
  lastUpdated?: string;
  changedSinceLastCheck?: boolean;
};

export type ConnectionTestResult = {
  store: {
    name: string;
    adminDomain: string;
    storefrontDomain: string;
    currency: string;
    timezone: string;
    plan: string;
    contactEmail: string;
    productCount: number | null;
  };
  policies: PolicyReport[];
  otherPolicies: Array<{ type: ShopPolicyType; title: string; url: string }>;
  authMode: 'client_credentials' | 'static_token';
  apiVersion: string;
  checkedAt: string;
};

const sha256 = (v: string) => crypto.createHash('sha256').update(v).digest('hex');

/** Strips HTML to count words (only for display; the full HTML is stored unchanged). */
function wordCount(html: string): number {
  const text = html.replace(/<[^>]*>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').trim();
  return text ? text.split(/\s+/).length : 0;
}

/**
 * The Phase 1 live test: reads store basics and every published policy,
 * saves a snapshot of each policy (only when it changed), and logs the result.
 * READ-ONLY: nothing in Shopify is changed.
 */
export async function runConnectionTest(db: DB, config: ShopifyConfig, actor: string): Promise<ConnectionTestResult> {
  const overview = await shopifyGraphQL<ShopOverviewData>(config, SHOP_OVERVIEW_QUERY);
  const policiesRes = await shopifyGraphQL<ShopPoliciesData>(config, SHOP_POLICIES_QUERY);

  const shop = overview.data.shop;
  const policies = policiesRes.data.shop.shopPolicies;
  const byType = new Map(policies.map((p) => [p.type, p]));

  const lastHash = db.prepare(
    'SELECT body_sha256 FROM policy_snapshots WHERE policy_type = ? ORDER BY id DESC LIMIT 1',
  );
  const saveSnapshot = db.prepare(
    `INSERT INTO policy_snapshots (policy_type, title, body_html, body_sha256, url, shopify_updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );

  const reports: PolicyReport[] = [];
  db.transaction(() => {
    for (const expected of EXPECTED_POLICIES) {
      const p = byType.get(expected.type);
      if (!p) {
        reports.push({ type: expected.type, name: expected.name, status: 'missing', why: expected.why });
        continue;
      }
      const hash = sha256(p.body);
      const previous = lastHash.get(p.type) as { body_sha256: string } | undefined;
      const changed = previous !== undefined && previous.body_sha256 !== hash;
      if (!previous || changed) saveSnapshot.run(p.type, p.title, p.body, hash, p.url, p.updatedAt);
      const words = wordCount(p.body);
      reports.push({
        type: p.type,
        name: expected.name,
        status: words === 0 ? 'empty' : 'published',
        why: expected.why,
        title: p.title,
        url: p.url,
        wordCount: words,
        lastUpdated: p.updatedAt,
        changedSinceLastCheck: changed,
      });
    }
    // Keep snapshots of any extra policies too (e.g. Terms of Sale), so nothing is ever lost.
    for (const p of policies) {
      if (EXPECTED_POLICIES.some((e) => e.type === p.type)) continue;
      const hash = sha256(p.body);
      const previous = lastHash.get(p.type) as { body_sha256: string } | undefined;
      if (!previous || previous.body_sha256 !== hash) saveSnapshot.run(p.type, p.title, p.body, hash, p.url, p.updatedAt);
    }
  })();

  const result: ConnectionTestResult = {
    store: {
      name: shop.name,
      adminDomain: shop.myshopifyDomain,
      storefrontDomain: shop.primaryDomain.host,
      currency: shop.currencyCode,
      timezone: shop.ianaTimezone,
      plan: shop.plan.publicDisplayName,
      contactEmail: shop.contactEmail,
      productCount: overview.data.productsCount?.count ?? null,
    },
    policies: reports,
    otherPolicies: policies
      .filter((p) => !EXPECTED_POLICIES.some((e) => e.type === p.type))
      .map((p) => ({ type: p.type, title: p.title, url: p.url })),
    authMode: config.auth.mode,
    apiVersion: config.apiVersion,
    checkedAt: new Date().toISOString(),
  };

  const missing = reports.filter((r) => r.status !== 'published').map((r) => r.name);
  audit(db, {
    actor,
    category: 'shopify',
    action: 'connection_test.success',
    summary: `Connected to ${shop.name} and read ${policies.length} policies${missing.length ? `; needs attention: ${missing.join(', ')}` : '; all core policies are published'}.`,
    detail: { store: shop.myshopifyDomain, apiVersion: config.apiVersion, policyTypes: policies.map((p) => p.type), missing },
  });

  return result;
}

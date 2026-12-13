/**
 * Phase 1 live connection test. READ-ONLY: it never changes anything in Shopify.
 * Run with:  npm run test:shopify
 */
import { databaseFileFromEnv, loadShopifyConfig } from '../config/env.js';
import { closeDatabase, openDatabase } from '../db/database.js';
import { seedDatabase } from '../db/seed.js';
import { audit } from '../security/auditLog.js';
import { runConnectionTest, type PolicyReport } from '../shopify/policies.js';
import { explain } from '../util/plainErrors.js';

const line = '─'.repeat(60);

function policyLine(p: PolicyReport): string {
  if (p.status === 'published') {
    const when = p.lastUpdated ? new Date(p.lastUpdated).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' }) : 'unknown date';
    const changed = p.changedSinceLastCheck ? '  (changed since last check, new copy saved)' : '';
    return `  ✅ ${p.name}: published, about ${p.wordCount} words, last updated ${when}${changed}`;
  }
  if (p.status === 'empty') return `  ⚠️  ${p.name}: exists but is EMPTY\n       Why it matters: ${p.why}`;
  return `  ❌ ${p.name}: NOT FOUND\n       Why it matters: ${p.why}`;
}

async function main(): Promise<void> {
  console.log(`\n🌿 Oak & Outlay: live store connection test (read-only)\n${line}`);

  const config = loadShopifyConfig();
  console.log(`Connecting to ${config.storeDomain} using ${config.auth.mode === 'client_credentials' ? 'your Dev Dashboard app keys' : 'your existing access token'}…`);

  const db = openDatabase(databaseFileFromEnv());
  seedDatabase(db);
  const r = await runConnectionTest(db, config, 'cli');

  console.log(`\n🎉 Connected! Shopify recognised your store.\n${line}`);
  console.log(`  Store name:        ${r.store.name}`);
  console.log(`  Storefront:        ${r.store.storefrontDomain}`);
  console.log(`  Shopify address:   ${r.store.adminDomain}`);
  console.log(`  Currency:          ${r.store.currency}`);
  console.log(`  Time zone:         ${r.store.timezone}`);
  console.log(`  Shopify plan:      ${r.store.plan}`);
  console.log(`  Contact email:     ${r.store.contactEmail}`);
  console.log(`  Products:          ${r.store.productCount ?? 'unknown'}`);

  console.log(`\n📜 Your published policies\n${line}`);
  r.policies.forEach((p) => console.log(policyLine(p)));
  if (r.otherPolicies.length) {
    console.log(`\n  Also found: ${r.otherPolicies.map((p) => p.title).join(', ')} (saved for reference)`);
  }

  const gaps = r.policies.filter((p) => p.status !== 'published');
  console.log(`\n${line}`);
  if (gaps.length === 0) {
    console.log('All five core policies are published. A copy of each was saved to the agent\'s memory.');
  } else {
    console.log(`${gaps.length} polic${gaps.length === 1 ? 'y needs' : 'ies need'} attention. Nothing was changed in your store.`);
    console.log('In Phase 2 the agent will draft suggested wording for these and put them in your Approval Queue');
    console.log('(marked "Review with an attorney before publishing"). It will never publish them without your YES.');
  }
  console.log('\nNote: these are automated checks, not legal advice.\n');

  if (config.storeDomain !== '1kf03v-ca.myshopify.com') {
    console.log(`Heads-up: you connected to ${config.storeDomain}, not 1kf03v-ca.myshopify.com. Double-check that's the right store.\n`);
  }
  closeDatabase();
}

main().catch((err) => {
  const plain = explain(err);
  console.log(`\n⚠️  ${plain.title}\n${line}\n${plain.whatHappened}\n\n👉 What to do: ${plain.whatToDo}\n`);
  if (plain.technical) console.log(`Technical detail (safe to share, contains no passwords): ${plain.technical}\n`);
  try {
    const db = openDatabase(databaseFileFromEnv());
    audit(db, { actor: 'cli', category: 'shopify', action: 'connection_test.failed', summary: plain.title, detail: { technical: plain.technical } });
  } catch {
    /* logging is best-effort here */
  }
  closeDatabase();
  process.exitCode = 1;
});

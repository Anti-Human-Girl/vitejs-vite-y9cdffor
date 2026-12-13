import type { DB } from './database.js';

type MemorySeed = { category: string; key: string; title: string; value: string };

/**
 * Oak & Outlay's permanent brand rules. Seeding uses INSERT OR IGNORE, so it
 * never overwrites anything the Architect has edited later in the Memory tab.
 */
export const BRAND_MEMORY_SEED: ReadonlyArray<MemorySeed> = [
  // ---- Identity ----
  { category: 'identity', key: 'store_name', title: 'Store name', value: 'Oak & Outlay' },
  { category: 'identity', key: 'architect', title: 'Owner & final decision-maker', value: 'Shelly Nations, the Architect. She holds final YES/NO authority over every live store decision.' },
  { category: 'identity', key: 'storefront_domain', title: 'Storefront web address', value: 'oakandoutlay.com' },
  { category: 'identity', key: 'admin_domain', title: 'Shopify admin address', value: '1kf03v-ca.myshopify.com' },
  { category: 'identity', key: 'support_email', title: 'Official support & sender email', value: 'hello@oakandoutlay.com' },
  { category: 'identity', key: 'location_currency', title: 'Location & currency', value: 'Texas, United States. Prices in USD. Payments through Shopify Payments, with Shopify Balance.' },

  // ---- Business ----
  { category: 'business', key: 'model', title: 'What we sell', value: 'Instant-download personal and household finance and organization spreadsheet templates. They work in Google Sheets (File → Make a copy) and Excel (2019 or later, or Microsoft 365). No physical items ship.' },
  { category: 'business', key: 'flagship_household_dashboard', title: 'Flagship product', value: 'Household Bills, Subscriptions & Maintenance Dashboard.' },
  { category: 'business', key: 'flagship_new_parent', title: 'Flagship product', value: 'New Parent & Maternity Leave Money Planner ($19).' },

  // ---- Voice ----
  { category: 'voice', key: 'tone', title: 'Brand tone & voice', value: 'Calm, warm, grounded, reassuring and clutter-free. Clear everyday English that makes household money and life planning feel manageable. Never hyped, pushy or overly corporate.' },
  { category: 'voice', key: 'anchor_line', title: 'Anchor line', value: 'Every recurring charge, every renewal date and every home task, in one calm place.' },
  { category: 'voice', key: 'avoid', title: 'Words and habits to avoid', value: 'No false urgency ("only 2 left!", countdown pressure), no exaggerated savings claims, no jargon, no ALL CAPS shouting, no guilt-based selling.' },

  // ---- Visual identity ----
  { category: 'visual', key: 'palette', title: 'Colour palette', value: 'Warm earthy neutrals: terracotta headers (#B5583A), soft sand accents (#E9DCC9), crisp white backgrounds (#FFFFFF), deep bark text (#3B2F2A).' },
  { category: 'visual', key: 'feel', title: 'Overall look', value: 'Calm, uncluttered layouts with generous white space and comfortable, readable text sizes.' },

  // ---- Policies ----
  { category: 'policy', key: 'existing_policies_first', title: 'Existing policies come first', value: 'On startup and during regular audits, pull Oak & Outlay\'s published Shopify policies (Refund, Privacy, Terms of Service, Shipping/Delivery, Contact). If a policy is accurate, complete and compliant, follow it strictly and never overwrite it. If one is missing, inaccurate, contradicts Shopify rules or has a possible legal gap, never publish a change automatically: flag the exact issue in plain English in the Approval Queue, explain why it matters, draft a recommended update marked "Review with an attorney before publishing," and wait for the Architect\'s explicit YES/NO.' },

  // ---- Mandatory disclaimers & licensing ----
  { category: 'disclaimer', key: 'planning', title: 'Planning disclaimer', value: 'Our templates are organizational planning tools. They are not financial, tax, legal or medical advice, and they do not connect to banks or cancel subscriptions automatically.' },
  { category: 'disclaimer', key: 'customer_privacy', title: 'Customer privacy reminder', value: 'Please use account nicknames (for example, "Visa ending 1234"). Never enter full bank account or card numbers into your template.' },
  { category: 'disclaimer', key: 'license', title: 'License line', value: '© 2026 Oak & Outlay. For personal use only. Please don\'t resell or share this file.' },

  // ---- Governance ----
  { category: 'governance', key: 'authority_rule', title: 'Approval rule', value: 'The agent never makes live store changes (products, policies, prices, discounts, publishing/archiving, collections, refunds or customer messages) without the Architect\'s explicit YES. Every proposal goes to the Approval Queue with Before vs. After, the reason, a risk level and Approve / Edit / Reject buttons.' },
  { category: 'governance', key: 'compliance_guardrail', title: 'Compliance guardrail', value: 'All legal, tax and policy checks are automated compliance flags for the Architect\'s review. The agent never claims to give formal legal or tax advice, and recommends an attorney or CPA where it matters.' },
];

export function seedDatabase(db: DB): { added: number } {
  const insert = db.prepare(
    `INSERT OR IGNORE INTO brand_memory (category, mem_key, title, value, source)
     VALUES (@category, @key, @title, @value, 'seed')`,
  );
  const setDefault = db.prepare(
    `INSERT OR IGNORE INTO settings (setting_key, value) VALUES (?, ?)`,
  );

  let added = 0;
  db.transaction(() => {
    for (const row of BRAND_MEMORY_SEED) added += insert.run(row).changes;
    // Autonomy starts PAUSED: nothing runs on its own until the Architect switches it on.
    setDefault.run('autonomy_paused', 'true');
  })();
  return { added };
}

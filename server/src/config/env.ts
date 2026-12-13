import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const here = path.dirname(fileURLToPath(import.meta.url));
/** The "server" folder (works from both src/ and dist/). */
export const SERVER_ROOT = path.resolve(here, '..', '..');

dotenv.config({ path: path.join(SERVER_ROOT, '.env'), quiet: true });

/** Thrown when a setting is missing or wrong. Its message is written for Shelly, not for engineers. */
export class SettingsError extends Error {
  constructor(public readonly problems: string[]) {
    super(
      'Some settings in your server/.env file need attention:\n' +
        problems.map((p) => `  • ${p}`).join('\n'),
    );
    this.name = 'SettingsError';
  }
}

const blankToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optionalText = z.preprocess(blankToUndefined, z.string().trim().optional());

const shopifySchema = z.object({
  SHOPIFY_STORE_DOMAIN: z
    .string({ error: 'SHOPIFY_STORE_DOMAIN is empty. It should be 1kf03v-ca.myshopify.com.' })
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/, {
      error: 'SHOPIFY_STORE_DOMAIN must look like "your-store.myshopify.com" (no https://, no slashes).',
    }),
  SHOPIFY_API_VERSION: z
    .string()
    .trim()
    .regex(/^\d{4}-(01|04|07|10)$/, { error: 'SHOPIFY_API_VERSION must look like 2026-10.' })
    .default('2026-10'),
  SHOPIFY_CLIENT_ID: optionalText,
  SHOPIFY_CLIENT_SECRET: optionalText,
  SHOPIFY_ADMIN_ACCESS_TOKEN: optionalText,
});

const serverSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(8787),
  DATABASE_PATH: z.string().trim().default('./data/oak-and-outlay.db'),
  APP_ORIGIN: z
    .string()
    .trim()
    .regex(/^https?:\/\/[^/\s]+$/, { error: 'APP_ORIGIN must be a web address with no path, like http://localhost:5173.' })
    .default('http://localhost:5173'),
  COOKIE_SECURE: z
    .preprocess((v) => (v === undefined || v === '' ? 'true' : String(v).toLowerCase()), z.enum(['true', 'false']))
    .transform((v) => v === 'true'),
  SESSION_SECRET: z
    .string({ error: 'SESSION_SECRET is empty. Run "npm run make:secret" and paste the result into .env.' })
    .min(32, { error: 'SESSION_SECRET is too short. Run "npm run make:secret" and paste the result into .env.' }),
  GEMINI_API_KEY: optionalText,
});

export type ShopifyConfig = {
  storeDomain: string;
  apiVersion: string;
  auth:
    | { mode: 'client_credentials'; clientId: string; clientSecret: string }
    | { mode: 'static_token'; accessToken: string };
};

export type ServerConfig = z.infer<typeof serverSchema> & { databaseFile: string };

function issuesToPlain(error: z.ZodError): string[] {
  return error.issues.map((i) => {
    const field = String(i.path[0] ?? 'setting');
    if (i.code === 'invalid_type' && i.input === undefined && !i.message.includes(field)) {
      return `${field} is missing.`;
    }
    return i.message.includes(field) ? i.message : `${field}: ${i.message}`;
  });
}

export function loadShopifyConfig(source: NodeJS.ProcessEnv = process.env): ShopifyConfig {
  const parsed = shopifySchema.safeParse(source);
  if (!parsed.success) throw new SettingsError(issuesToPlain(parsed.error));
  const e = parsed.data;

  if (e.SHOPIFY_CLIENT_ID && e.SHOPIFY_CLIENT_SECRET) {
    return {
      storeDomain: e.SHOPIFY_STORE_DOMAIN,
      apiVersion: e.SHOPIFY_API_VERSION,
      auth: { mode: 'client_credentials', clientId: e.SHOPIFY_CLIENT_ID, clientSecret: e.SHOPIFY_CLIENT_SECRET },
    };
  }
  if (e.SHOPIFY_ADMIN_ACCESS_TOKEN) {
    return {
      storeDomain: e.SHOPIFY_STORE_DOMAIN,
      apiVersion: e.SHOPIFY_API_VERSION,
      auth: { mode: 'static_token', accessToken: e.SHOPIFY_ADMIN_ACCESS_TOKEN },
    };
  }
  const problems: string[] = [];
  if (e.SHOPIFY_CLIENT_ID && !e.SHOPIFY_CLIENT_SECRET) problems.push('SHOPIFY_CLIENT_SECRET is empty (you filled in the Client ID but not the Client Secret).');
  else if (!e.SHOPIFY_CLIENT_ID && e.SHOPIFY_CLIENT_SECRET) problems.push('SHOPIFY_CLIENT_ID is empty (you filled in the Client Secret but not the Client ID).');
  else problems.push('No Shopify key yet. Fill in SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET from the Shopify Dev Dashboard.');
  throw new SettingsError(problems);
}

export function loadServerConfig(source: NodeJS.ProcessEnv = process.env): ServerConfig {
  const parsed = serverSchema.safeParse(source);
  if (!parsed.success) throw new SettingsError(issuesToPlain(parsed.error));
  const databaseFile = path.isAbsolute(parsed.data.DATABASE_PATH)
    ? parsed.data.DATABASE_PATH
    : path.resolve(SERVER_ROOT, parsed.data.DATABASE_PATH);
  return { ...parsed.data, databaseFile };
}

/** Database location without requiring the other server secrets (used by CLI scripts). */
export function databaseFileFromEnv(source: NodeJS.ProcessEnv = process.env): string {
  const raw = (source.DATABASE_PATH ?? '').trim() || './data/oak-and-outlay.db';
  return path.isAbsolute(raw) ? raw : path.resolve(SERVER_ROOT, raw);
}

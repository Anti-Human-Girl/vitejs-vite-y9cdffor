import type { ShopifyConfig } from '../config/env.js';
import { allowOutboundHost, safeFetch } from '../security/outbound.js';
import { ShopifyError } from '../util/plainErrors.js';

type CachedToken = { token: string; expiresAt: number; scopes: string[] };
let cached: CachedToken | undefined;

/** Refresh this long before Shopify's expiry so a request never uses a dying key. */
const REFRESH_EARLY_MS = 10 * 60 * 1000;

/** Returns a valid Admin API access token, fetching a new one when needed. */
export async function getAccessToken(config: ShopifyConfig): Promise<{ token: string; scopes: string[] | null }> {
  allowOutboundHost(config.storeDomain);

  if (config.auth.mode === 'static_token') {
    return { token: config.auth.accessToken, scopes: null };
  }
  if (cached && cached.expiresAt - REFRESH_EARLY_MS > Date.now()) {
    return { token: cached.token, scopes: cached.scopes };
  }

  const body = new URLSearchParams({
    grant_type: 'client_credentials',
    client_id: config.auth.clientId,
    client_secret: config.auth.clientSecret,
  });

  let res: Response;
  try {
    res = await safeFetch(`https://${config.storeDomain}/admin/oauth/access_token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body,
      timeoutMs: 15_000,
    });
  } catch (err) {
    throw networkError(err);
  }

  const text = await res.text();
  if (!res.ok) throw tokenError(res.status, text);

  let data: { access_token?: string; scope?: string; expires_in?: number };
  try {
    data = JSON.parse(text);
  } catch {
    throw new ShopifyError('unexpected', 'Shopify sent back a reply the server could not read.', 'Wait a minute and try again.', `token endpoint returned non-JSON (HTTP ${res.status})`);
  }
  if (!data.access_token) {
    throw new ShopifyError('unexpected', 'Shopify did not send back an access key.', 'Check that the app is installed on your store in the Dev Dashboard, then try again.');
  }

  const lifetimeMs = (typeof data.expires_in === 'number' && data.expires_in > 0 ? data.expires_in : 86_400) * 1000;
  cached = {
    token: data.access_token,
    expiresAt: Date.now() + lifetimeMs,
    scopes: (data.scope ?? '').split(',').map((s) => s.trim()).filter(Boolean),
  };
  return { token: cached.token, scopes: cached.scopes };
}

/** Forget the cached key (used after Shopify says it is no longer valid). */
export function clearCachedToken(): void {
  cached = undefined;
}

export function networkError(err: unknown): ShopifyError {
  const detail = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  if (/ENOTFOUND|getaddrinfo/i.test(detail)) {
    return new ShopifyError('store_not_found', 'The server could not find your store\'s address on the internet.', 'Check SHOPIFY_STORE_DOMAIN in server/.env. It should be exactly 1kf03v-ca.myshopify.com.', detail);
  }
  if (/timeout|aborted/i.test(detail)) {
    return new ShopifyError('network', 'Shopify took too long to answer.', 'Check your internet connection and try again in a minute.', detail);
  }
  return new ShopifyError('network', 'The server could not reach Shopify.', 'Check your internet connection and try again. If you are on a work or hotel Wi-Fi, try another network.', detail);
}

function tokenError(status: number, text: string): ShopifyError {
  const technical = `token endpoint HTTP ${status}: ${text.slice(0, 200)}`;
  if (status === 400 || status === 401) {
    if (/not.*installed|shop_not_permitted|app_not_installed/i.test(text)) {
      return new ShopifyError('app_not_installed', 'Your app exists, but it is not installed on the Oak & Outlay store yet.', 'In the Shopify Dev Dashboard, open your app, click "Install app", and choose your store. Then try again.', technical);
    }
    return new ShopifyError('bad_credentials', 'Shopify did not accept the Client ID / Client Secret.', 'In the Dev Dashboard, open your app → Settings, and copy the Client ID and Client Secret again into server/.env (no extra spaces). Make sure the app is installed on your store.', technical);
  }
  if (status === 404) {
    return new ShopifyError('store_not_found', 'Shopify could not find a store at that address.', 'Check SHOPIFY_STORE_DOMAIN in server/.env. It should be exactly 1kf03v-ca.myshopify.com.', technical);
  }
  if (status >= 500) {
    return new ShopifyError('shopify_down', 'Shopify is having a temporary problem.', 'Wait a few minutes and try again. You can check status.shopify.com.', technical);
  }
  return new ShopifyError('unexpected', 'Shopify refused to hand out an access key.', 'Check that the app is installed on your store and that the Client ID and Secret are correct.', technical);
}

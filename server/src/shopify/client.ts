import type { ShopifyConfig } from '../config/env.js';
import { safeFetch } from '../security/outbound.js';
import { ShopifyError } from '../util/plainErrors.js';
import { clearCachedToken, getAccessToken, networkError } from './auth.js';

export type ThrottleStatus = { maximumAvailable: number; currentlyAvailable: number; restoreRate: number };
export type GraphQLResult<T> = { data: T; cost?: { requestedQueryCost: number; actualQueryCost: number; throttleStatus: ThrottleStatus } };

type GraphQLError = { message: string; extensions?: { code?: string; requiredAccess?: string } };

const MAX_ATTEMPTS = 5;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Exponential backoff with jitter: ~0.5s, 1s, 2s, 4s (capped at 8s). */
function backoffMs(attempt: number, retryAfterHeader?: string | null): number {
  const retryAfter = retryAfterHeader ? Number(retryAfterHeader) * 1000 : NaN;
  if (Number.isFinite(retryAfter) && retryAfter > 0) return Math.min(retryAfter, 10_000);
  return Math.min(8_000, 500 * 2 ** (attempt - 1)) + Math.floor(Math.random() * 250);
}

/**
 * Runs one Admin GraphQL operation against the pinned API version.
 * Retries automatically on rate limits (429 / THROTTLED) and temporary Shopify errors (5xx).
 * Variables are always sent separately from the query text, never pasted into it.
 */
export async function shopifyGraphQL<T>(
  config: ShopifyConfig,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<GraphQLResult<T>> {
  const endpoint = `https://${config.storeDomain}/admin/api/${config.apiVersion}/graphql.json`;
  let refreshedToken = false;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const { token } = await getAccessToken(config);

    let res: Response;
    try {
      res = await safeFetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Shopify-Access-Token': token },
        body: JSON.stringify({ query, variables }),
        timeoutMs: 20_000,
      });
    } catch (err) {
      if (attempt < MAX_ATTEMPTS) {
        await sleep(backoffMs(attempt));
        continue;
      }
      throw networkError(err);
    }

    if (res.status === 429 || res.status >= 500) {
      if (attempt < MAX_ATTEMPTS) {
        await sleep(backoffMs(attempt, res.headers.get('retry-after')));
        continue;
      }
      throw res.status === 429
        ? new ShopifyError('rate_limited', 'Shopify asked the server to slow down, and it is still busy.', 'Wait a minute and try again.', `HTTP 429 after ${attempt} attempts`)
        : new ShopifyError('shopify_down', 'Shopify is having a temporary problem.', 'Wait a few minutes and try again. You can check status.shopify.com.', `HTTP ${res.status} after ${attempt} attempts`);
    }

    if (res.status === 401) {
      // The key may have just expired: get a fresh one once, then give up.
      if (config.auth.mode === 'client_credentials' && !refreshedToken) {
        clearCachedToken();
        refreshedToken = true;
        continue;
      }
      throw new ShopifyError(
        'bad_credentials',
        'Shopify did not accept the server\'s access key.',
        config.auth.mode === 'static_token'
          ? 'Your SHOPIFY_ADMIN_ACCESS_TOKEN may have been revoked. Generate a new one or switch to the Dev Dashboard Client ID / Secret.'
          : 'In the Dev Dashboard, check the app is still installed on your store, and copy the Client ID / Secret again.',
        'HTTP 401',
      );
    }
    if (res.status === 402) {
      throw new ShopifyError('unexpected', 'Shopify says this store is frozen or its plan has a billing issue.', 'Log in to your Shopify admin and check Settings → Plan.', 'HTTP 402');
    }
    if (res.status === 403) {
      throw new ShopifyError('missing_permission', 'The app does not have permission for this.', 'In the Dev Dashboard, add the permissions listed in the guide (read_legal_policies, read_products), release a new version, and approve it on your store.', 'HTTP 403');
    }
    if (res.status === 404) {
      throw new ShopifyError('store_not_found', 'Shopify could not find that store or API version.', 'Check SHOPIFY_STORE_DOMAIN and SHOPIFY_API_VERSION in server/.env.', 'HTTP 404');
    }

    let payload: { data?: T; errors?: GraphQLError[]; extensions?: { cost?: GraphQLResult<T>['cost'] } };
    try {
      payload = await res.json();
    } catch {
      throw new ShopifyError('unexpected', 'Shopify sent back a reply the server could not read.', 'Wait a minute and try again.', `HTTP ${res.status} non-JSON`);
    }

    const errors = payload.errors ?? [];
    if (errors.some((e) => e.extensions?.code === 'THROTTLED')) {
      if (attempt < MAX_ATTEMPTS) {
        const t = payload.extensions?.cost?.throttleStatus;
        const needed = payload.extensions?.cost?.requestedQueryCost ?? 100;
        const wait = t && t.restoreRate > 0 ? Math.ceil(((needed - t.currentlyAvailable) / t.restoreRate) * 1000) : backoffMs(attempt);
        await sleep(Math.min(Math.max(wait, 500), 10_000));
        continue;
      }
      throw new ShopifyError('rate_limited', 'Shopify asked the server to slow down.', 'Wait a minute and try again.', 'THROTTLED');
    }
    const denied = errors.find((e) => e.extensions?.code === 'ACCESS_DENIED' || /access denied/i.test(e.message));
    if (denied) {
      const needs = denied.extensions?.requiredAccess
        ? ` Shopify says it needs: ${denied.extensions.requiredAccess.replace(/[.\s]+$/, '')}.`
        : '';
      throw new ShopifyError(
        'missing_permission',
        `The app is missing a permission it needs for this.${needs}`,
        'In the Dev Dashboard, open your app → Versions → Create version, tick read_legal_policies and read_products, click Release, then approve the update on your store.',
        denied.message,
      );
    }
    if (errors.length > 0 || !payload.data) {
      throw new ShopifyError('unexpected', 'Shopify could not answer that question.', 'Try again in a minute. If it keeps happening, share the technical detail with your developer.', errors.map((e) => e.message).join(' | ').slice(0, 300));
    }

    return { data: payload.data, cost: payload.extensions?.cost };
  }
  throw new ShopifyError('unexpected', 'Shopify did not respond after several tries.', 'Wait a few minutes and try again.');
}

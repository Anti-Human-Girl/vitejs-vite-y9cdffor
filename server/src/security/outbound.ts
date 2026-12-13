/**
 * SSRF guard: the server may only talk to an explicit list of outside hosts.
 * Any URL built from untrusted text (a product note, a customer message...)
 * that points anywhere else is refused before a connection is opened.
 */
const allowedHosts = new Set<string>(['generativelanguage.googleapis.com']);

export function allowOutboundHost(host: string): void {
  allowedHosts.add(host.toLowerCase());
}

export class OutboundBlockedError extends Error {
  constructor(url: string) {
    super(`Blocked an outgoing request to a site that is not on the approved list (${safeHost(url)}).`);
    this.name = 'OutboundBlockedError';
  }
}

function safeHost(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'invalid address';
  }
}

export function assertAllowedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new OutboundBlockedError(raw);
  }
  const host = url.hostname.toLowerCase();
  if (
    url.protocol !== 'https:' ||
    url.username !== '' ||
    url.password !== '' ||
    (url.port !== '' && url.port !== '443') ||
    !allowedHosts.has(host)
  ) {
    throw new OutboundBlockedError(raw);
  }
  return url;
}

/** fetch() that only reaches approved hosts, never follows redirects elsewhere, and always times out. */
export async function safeFetch(raw: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  const url = assertAllowedUrl(raw);
  const { timeoutMs = 20_000, ...rest } = init;
  return fetch(url, { ...rest, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
}

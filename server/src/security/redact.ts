/** Field names whose values must never be written to logs. */
const SECRET_KEY = /(token|secret|password|passwd|authorization|cookie|api[-_]?key|session|csrf|hmac|signature)/i;

/** Known secret shapes: Shopify tokens/secrets, Google API keys, bearer tokens. */
const SECRET_VALUE = /(shp(at|ss|ca|pa|ua)_[A-Za-z0-9]{10,})|(AIza[0-9A-Za-z_-]{20,})|(Bearer\s+[A-Za-z0-9._~+/=-]{10,})/g;

export function redactString(text: string): string {
  return text.replace(SECRET_VALUE, '[hidden]');
}

/** Deep-copies a value with every secret-looking field or value replaced by "[hidden]". */
export function redact(value: unknown, depth = 0): unknown {
  if (depth > 8) return '[too deep]';
  if (typeof value === 'string') return redactString(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = SECRET_KEY.test(k) ? '[hidden]' : redact(v, depth + 1);
    }
    return out;
  }
  return value;
}

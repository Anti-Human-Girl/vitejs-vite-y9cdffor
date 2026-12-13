import { SettingsError } from '../config/env.js';
import { OutboundBlockedError } from '../security/outbound.js';
import { redactString } from '../security/redact.js';

export type ShopifyProblem =
  | 'bad_credentials'
  | 'missing_permission'
  | 'store_not_found'
  | 'app_not_installed'
  | 'rate_limited'
  | 'network'
  | 'shopify_down'
  | 'unexpected';

/** An error from Shopify, already translated into calm plain English with a next step. */
export class ShopifyError extends Error {
  constructor(
    public readonly problem: ShopifyProblem,
    message: string,
    public readonly nextStep: string,
    public readonly technical?: string,
  ) {
    super(message);
    this.name = 'ShopifyError';
  }
}

export type PlainExplanation = { title: string; whatHappened: string; whatToDo: string; technical?: string };

/** Turns any error into something Shelly can read and act on. Never includes secrets or stack traces. */
export function explain(err: unknown): PlainExplanation {
  if (err instanceof SettingsError) {
    return {
      title: 'A setting needs your attention',
      whatHappened: err.message,
      whatToDo: 'Open the file server/.env, fix the line(s) listed above, save the file, and run the same command again.',
    };
  }
  if (err instanceof ShopifyError) {
    return {
      title: 'Shopify connection problem',
      whatHappened: err.message,
      whatToDo: err.nextStep,
      technical: err.technical ? redactString(err.technical).slice(0, 300) : undefined,
    };
  }
  if (err instanceof OutboundBlockedError) {
    return {
      title: 'An outgoing request was blocked for safety',
      whatHappened: err.message,
      whatToDo: 'Nothing to fix unless you expected this. Check SHOPIFY_STORE_DOMAIN in server/.env.',
    };
  }
  return {
    title: 'Something unexpected happened',
    whatHappened: 'The server hit an error it did not expect. No store changes were made.',
    whatToDo: 'Try again in a minute. If it keeps happening, copy the "technical detail" line and share it with your developer (it contains no passwords).',
    technical: err instanceof Error ? redactString(`${err.name}: ${err.message}`).slice(0, 300) : undefined,
  };
}

# Oak & Outlay Agent Server: Phase 1

This folder holds the "engine room" of your store agent. In Phase 1 it can:

- let **only you** log in (your password is stored as a one-way scramble that can't be turned back into the password, and login locks for 15 minutes after 5 wrong tries)
- remember Oak & Outlay's brand rules, voice, colours, disclaimers and license line in its own database
- connect to your Shopify store **read-only** and pull your store details plus your published policies (Refund, Privacy, Terms, Shipping/Delivery, Contact)
- keep a tamper-evident activity log: if anyone quietly edits or deletes a past entry, the log will show it

It **cannot change anything in your store yet**. Changes come in Phase 2, and every one will need your YES.

## The commands you'll use

Type these in the Terminal, inside the `server` folder:

| Command | What it does |
|---|---|
| `npm install` | Downloads the building blocks (once, ~1 minute) |
| `npm run make:secret` | Prints a long random key for `SESSION_SECRET` |
| `npm run setup:architect` | Creates your login (or resets your password) |
| `npm run test:shopify` | Live, read-only test: shows your store and policy checklist |
| `npm run dev` | Starts the server on your computer (stop it with Control + C) |

## Where things live

| Path | What it is |
|---|---|
| `.env` | Your private keys. **Never share or upload.** (Already blocked from GitHub.) |
| `.env.example` | The blank template you copy to make `.env` |
| `data/oak-and-outlay.db` | The agent's memory database (created automatically, also blocked from GitHub) |
| `src/db/seed.ts` | The brand rules the agent starts with |
| `src/shopify/` | How the agent talks to Shopify (pinned to API version 2026-10) |
| `src/security/` | Login, lockout, cookie, CSRF, activity-log and outgoing-request protections |

## Shopify permissions (least privilege)

Phase 1 needs only these two **read-only** permissions on your Dev Dashboard app:

- `read_legal_policies`: read your Refund, Privacy, Terms, Shipping and Contact policies
- `read_products`: count and read your products

Later phases will ask you to add more, one at a time, each with a plain-English reason.

## Server addresses (for reference)

| Address | Who can use it |
|---|---|
| `GET /api/health` | Anyone (just says "running") |
| `POST /api/auth/login` | Login form |
| `GET /api/auth/me` | Logged-in only |
| `POST /api/auth/logout` | Logged-in only (needs the CSRF token) |
| `GET /api/health/security` | Logged-in only: the Security Health checklist |
| `GET /api/shopify/connection-test` | Logged-in only: the same live test as `npm run test:shopify` |

*All policy and legal checks are automated flags for your review, not legal or tax advice.*

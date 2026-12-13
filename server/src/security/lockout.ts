import type { DB } from '../db/database.js';

const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;

type Row = { failures: number; first_failed_at: number; locked_until: number | null };

/** Two keys per attempt: the username (stops slow password guessing) and the IP (stops spraying). */
export function attemptKeys(username: string, ip: string): string[] {
  return [`user:${username.trim().toLowerCase()}`, `ip:${ip}`];
}

/** If any key is locked, returns the minutes remaining; otherwise null. */
export function lockedMinutesLeft(db: DB, keys: string[], now = Date.now()): number | null {
  const get = db.prepare('SELECT failures, first_failed_at, locked_until FROM login_attempts WHERE attempt_key = ?');
  let longest = 0;
  for (const k of keys) {
    const row = get.get(k) as Row | undefined;
    if (row?.locked_until && row.locked_until > now) longest = Math.max(longest, row.locked_until - now);
  }
  return longest > 0 ? Math.ceil(longest / 60_000) : null;
}

/** Records a failure on every key. Returns true if this failure triggered a lock. */
export function recordFailure(db: DB, keys: string[], now = Date.now()): boolean {
  let locked = false;
  const get = db.prepare('SELECT failures, first_failed_at, locked_until FROM login_attempts WHERE attempt_key = ?');
  const upsert = db.prepare(
    `INSERT INTO login_attempts (attempt_key, failures, first_failed_at, locked_until)
     VALUES (@k, @failures, @first, @locked)
     ON CONFLICT(attempt_key) DO UPDATE SET failures = @failures, first_failed_at = @first, locked_until = @locked`,
  );
  db.transaction(() => {
    for (const k of keys) {
      const row = get.get(k) as Row | undefined;
      const fresh = !row || now - row.first_failed_at > WINDOW_MS;
      const failures = fresh ? 1 : row.failures + 1;
      const first = fresh ? now : row.first_failed_at;
      const lockUntil = failures >= MAX_FAILURES ? now + LOCK_MS : null;
      if (lockUntil) locked = true;
      upsert.run({ k, failures, first, locked: lockUntil });
    }
  })();
  return locked;
}

export function clearFailures(db: DB, keys: string[]): void {
  const del = db.prepare('DELETE FROM login_attempts WHERE attempt_key = ?');
  for (const k of keys) del.run(k);
}

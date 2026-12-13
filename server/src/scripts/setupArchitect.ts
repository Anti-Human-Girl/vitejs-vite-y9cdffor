/**
 * Creates (or resets) the Architect login.
 * Run with:  npm run setup:architect
 * The password is typed privately (nothing shows on screen) and stored only as an Argon2id hash.
 */
import readline from 'node:readline';
import { databaseFileFromEnv } from '../config/env.js';
import { closeDatabase, openDatabase } from '../db/database.js';
import { seedDatabase } from '../db/seed.js';
import { audit } from '../security/auditLog.js';
import { hashPassword, passwordProblem } from '../security/password.js';

const interactive = Boolean(process.stdin.isTTY);

/** Reads one line. In a real terminal, hidden mode shows nothing while typing. */
function makeAsker() {
  if (!interactive) {
    // Non-interactive (piped input): read all lines up front.
    const lines: string[] = [];
    const rl = readline.createInterface({ input: process.stdin });
    const ready = new Promise<void>((resolve) => {
      rl.on('line', (l) => lines.push(l));
      rl.on('close', () => resolve());
    });
    return {
      ask: async (q: string) => {
        await ready;
        process.stdout.write(q + '\n');
        return lines.shift() ?? '';
      },
      close: () => rl.close(),
    };
  }

  let muted = false;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const rlAny = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  const original = rlAny._writeToOutput.bind(rl);
  rlAny._writeToOutput = (s: string) => {
    if (!muted || s.includes('\n') || s.includes('\r')) original(muted ? '\n' : s);
  };
  return {
    ask: (q: string, hidden = false) =>
      new Promise<string>((resolve) => {
        muted = false;
        rl.question(q, (answer) => {
          muted = false;
          resolve(answer);
        });
        muted = hidden;
      }),
    close: () => rl.close(),
  };
}

async function main(): Promise<void> {
  const db = openDatabase(databaseFileFromEnv());
  seedDatabase(db);
  const { ask, close } = makeAsker();

  console.log('\n🌿 Oak & Outlay — create your Architect login\n');
  const existing = db.prepare('SELECT id, username FROM architect ORDER BY id LIMIT 1').get() as { id: number; username: string } | undefined;
  if (existing) {
    console.log(`A login already exists for "${existing.username}". Continuing will REPLACE its password and log out every device.`);
    const confirm = (await ask('Type YES to continue, or anything else to stop: ')).trim();
    if (confirm !== 'YES') {
      console.log('Stopped. Nothing was changed.');
      close();
      closeDatabase();
      return;
    }
  }

  let username = existing?.username ?? '';
  if (!existing) {
    while (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) {
      username = (await ask('Choose a username (for example: shelly): ')).trim();
      if (!/^[A-Za-z0-9._@-]{3,60}$/.test(username)) {
        console.log('  Please use 3–60 letters, numbers, dots, dashes or @ (no spaces).');
        if (!interactive && username === '') throw new Error('No username provided.');
      }
    }
  }

  let password = '';
  for (let tries = 0; tries < 5; tries++) {
    console.log('\nNow type a password. For your privacy, nothing will appear on screen while you type.');
    const first = await ask('Password: ', true);
    const problem = passwordProblem(first, username);
    if (problem) {
      console.log(`  ${problem}`);
      continue;
    }
    const second = await ask('Type the same password again: ', true);
    if (first !== second) {
      console.log('  Those two didn\'t match. Let\'s try again.');
      continue;
    }
    password = first;
    break;
  }
  close();
  if (!password) {
    console.log('\nNo password was saved. Run  npm run setup:architect  again when you are ready.');
    closeDatabase();
    process.exitCode = 1;
    return;
  }

  const hash = await hashPassword(password);
  db.transaction(() => {
    if (existing) {
      db.prepare("UPDATE architect SET password_hash = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id = ?").run(hash, existing.id);
      db.prepare('DELETE FROM sessions WHERE architect_id = ?').run(existing.id);
    } else {
      db.prepare('INSERT INTO architect (username, password_hash) VALUES (?, ?)').run(username, hash);
    }
  })();
  audit(db, {
    actor: 'cli',
    category: 'auth',
    action: existing ? 'architect.password_reset' : 'architect.created',
    summary: existing ? `Password reset for ${username}; all devices logged out.` : `Architect login created for ${username}.`,
  });
  closeDatabase();
  console.log(`\n✅ Done! Your login "${username}" is ready. Keep your password somewhere safe, like a password manager.\n`);
}

main().catch((err) => {
  console.error('\n⚠️  Could not save your login:', err instanceof Error ? err.message : err);
  closeDatabase();
  process.exit(1);
});

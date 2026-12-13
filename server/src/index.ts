import { createApp } from './app.js';
import { loadServerConfig } from './config/env.js';
import { closeDatabase, openDatabase } from './db/database.js';
import { seedDatabase } from './db/seed.js';
import { audit } from './security/auditLog.js';
import { purgeExpiredSessions } from './security/session.js';
import { explain } from './util/plainErrors.js';

function main(): void {
  const config = loadServerConfig();
  const db = openDatabase(config.databaseFile);
  const { added } = seedDatabase(db);

  const architectCount = (db.prepare('SELECT COUNT(*) AS n FROM architect').get() as { n: number }).n;
  if (architectCount === 0) {
    console.log('\nℹ️  No login has been created yet. Run:  npm run setup:architect\n');
  }

  purgeExpiredSessions(db);
  const cleanup = setInterval(() => purgeExpiredSessions(db), 15 * 60 * 1000);
  cleanup.unref();

  const app = createApp(db, config);
  const server = app.listen(config.PORT, () => {
    audit(db, { actor: 'system', category: 'system', action: 'server.start', summary: `Server started on port ${config.PORT}.`, detail: { seededMemories: added, env: config.NODE_ENV } });
    console.log(`🌿 Oak & Outlay agent server is running at http://localhost:${config.PORT}`);
    if (added > 0) console.log(`   Saved ${added} brand rules into memory.`);
  });

  const shutdown = (signal: string) => {
    console.log(`\nShutting down (${signal})…`);
    server.close(() => {
      try {
        audit(db, { actor: 'system', category: 'system', action: 'server.stop', summary: 'Server stopped.' });
      } finally {
        closeDatabase();
        process.exit(0);
      }
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

try {
  main();
} catch (err) {
  const plain = explain(err);
  console.error(`\n⚠️  ${plain.title}\n\n${plain.whatHappened}\n\nWhat to do: ${plain.whatToDo}\n`);
  if (plain.technical) console.error(`Technical detail: ${plain.technical}\n`);
  process.exit(1);
}

/**
 * Database migrations. Each migration runs exactly once, in order, and is
 * recorded in schema_migrations. Never edit a migration that has shipped:
 * add a new one instead.
 */
export const MIGRATIONS: ReadonlyArray<{ version: number; name: string; sql: string }> = [
  {
    version: 1,
    name: 'phase1_core',
    sql: `
      -- The one person allowed to log in and approve changes (Shelly, the Architect).
      CREATE TABLE architect (
        id             INTEGER PRIMARY KEY,
        username       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
        password_hash  TEXT    NOT NULL,
        created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      -- Logged-in sessions. Only a SHA-256 hash of the session id is stored,
      -- so a stolen database copy cannot be used to log in.
      CREATE TABLE sessions (
        id_hash       TEXT    PRIMARY KEY,
        architect_id  INTEGER NOT NULL REFERENCES architect(id) ON DELETE CASCADE,
        csrf_token    TEXT    NOT NULL,
        ip            TEXT,
        user_agent    TEXT,
        created_at    INTEGER NOT NULL,
        last_seen_at  INTEGER NOT NULL,
        expires_at    INTEGER NOT NULL
      );
      CREATE INDEX idx_sessions_expires ON sessions(expires_at);

      -- Failed-login tracking for brute-force lockout.
      CREATE TABLE login_attempts (
        attempt_key      TEXT    PRIMARY KEY,
        failures         INTEGER NOT NULL DEFAULT 0,
        first_failed_at  INTEGER NOT NULL,
        locked_until     INTEGER
      );

      -- Long-term store & Architect memory (brand rules, voice, disclaimers...).
      CREATE TABLE brand_memory (
        id          INTEGER PRIMARY KEY,
        category    TEXT NOT NULL,
        mem_key     TEXT NOT NULL,
        title       TEXT NOT NULL,
        value       TEXT NOT NULL,
        source      TEXT NOT NULL DEFAULT 'seed',
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        UNIQUE (category, mem_key)
      );

      -- Copies of the store's published Shopify policies, every time they are pulled.
      CREATE TABLE policy_snapshots (
        id                  INTEGER PRIMARY KEY,
        policy_type         TEXT NOT NULL,
        title               TEXT NOT NULL,
        body_html           TEXT NOT NULL,
        body_sha256         TEXT NOT NULL,
        url                 TEXT,
        shopify_updated_at  TEXT,
        fetched_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE INDEX idx_policy_snapshots_type ON policy_snapshots(policy_type, fetched_at);

      -- Conversation & task history (used from Phase 2).
      CREATE TABLE conversations (
        id          INTEGER PRIMARY KEY,
        title       TEXT NOT NULL,
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE TABLE messages (
        id               INTEGER PRIMARY KEY,
        conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
        role             TEXT NOT NULL CHECK (role IN ('architect','agent','tool','system')),
        content          TEXT NOT NULL,
        created_at       TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
      CREATE TABLE tasks (
        id           INTEGER PRIMARY KEY,
        kind         TEXT NOT NULL,
        status       TEXT NOT NULL CHECK (status IN ('queued','running','done','failed','cancelled')),
        payload_json TEXT,
        result_json  TEXT,
        created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        finished_at  TEXT
      );

      -- Every proposal and the Architect's YES/NO (and why), so the agent learns her taste.
      CREATE TABLE decisions (
        id                INTEGER PRIMARY KEY,
        title             TEXT NOT NULL,
        proposal_json     TEXT NOT NULL,
        risk_level        TEXT NOT NULL CHECK (risk_level IN ('low','medium','high','legal_review')),
        status            TEXT NOT NULL CHECK (status IN ('pending','approved','rejected','executed','failed','rolled_back')),
        architect_reason  TEXT,
        rollback_json     TEXT,
        created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        decided_at        TEXT
      );

      -- Brand notes, policy docs and SOPs the Architect pastes in.
      CREATE TABLE knowledge_docs (
        id          INTEGER PRIMARY KEY,
        title       TEXT NOT NULL,
        body        TEXT NOT NULL,
        source      TEXT NOT NULL DEFAULT 'architect',
        created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
        updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );

      -- Tamper-evident activity log. Each row's hash covers the previous row's hash,
      -- so editing or deleting any past row breaks the chain and is detected.
      CREATE TABLE audit_log (
        id          INTEGER PRIMARY KEY,
        ts          TEXT NOT NULL,
        actor       TEXT NOT NULL,
        category    TEXT NOT NULL,
        action      TEXT NOT NULL,
        summary     TEXT NOT NULL,
        detail_json TEXT NOT NULL,
        prev_hash   TEXT NOT NULL,
        hash        TEXT NOT NULL UNIQUE
      );
      CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON audit_log
        BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;
      CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON audit_log
        BEGIN SELECT RAISE(ABORT, 'audit_log is append-only'); END;

      -- Simple settings, including the PAUSE ALL AUTONOMY kill switch.
      CREATE TABLE settings (
        setting_key  TEXT PRIMARY KEY,
        value        TEXT NOT NULL,
        updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
      );
    `,
  },
];

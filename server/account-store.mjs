import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';

const derive = promisify(scrypt);
const lifetime = 30 * 24 * 60 * 60 * 1000;
const digest = token => createHash('sha256').update(token).digest();
const validToken = token => typeof token === 'string' && /^[\w-]{43}$/.test(token);

// One worker at a time on the single shared CPU, leaving the event loop free
// for the simulation. Bound the number of requests retaining passwords.
let pending = 0;
let tail = Promise.resolve();
async function passwordHash(password, salt) {
  if (pending >= 16) throw Object.assign(new Error('Sign-in busy.'), { code: 'AUTH_BUSY' });
  pending++;
  const previous = tail;
  let release;
  tail = new Promise(resolve => { release = resolve; });
  await previous;
  try {
    // OWASP's 32 MiB scrypt configuration for memory-constrained hosts.
    return await derive(password, salt, 32, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 ** 2 });
  } finally {
    pending--;
    release();
  }
}

// The HTTP layer validates and normalizes credentials and pilot backups.
export function openAccountStore(path) {
  const db = new DatabaseSync(path);
  try {
    db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      CREATE TABLE IF NOT EXISTS accounts (
        id INTEGER PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        salt BLOB NOT NULL,
        password_hash BLOB NOT NULL,
        revision INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER,
        pilot_name TEXT,
        backup TEXT
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash BLOB PRIMARY KEY NOT NULL,
        account_id INTEGER NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        expires INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
    `);
  } catch (error) {
    db.close();
    throw error;
  }
  const add = db.prepare(`INSERT INTO accounts(username,salt,password_hash)
    VALUES (?,?,?) ON CONFLICT(username) DO NOTHING RETURNING id`);
  const find = db.prepare('SELECT id,salt,password_hash FROM accounts WHERE username=?');
  const prune = db.prepare('DELETE FROM sessions WHERE expires<=?');
  const issue = db.prepare('INSERT INTO sessions(token_hash,account_id,expires) VALUES (?,?,?)');
  const lookup = db.prepare(`SELECT id,username,revision,updated_at AS updatedAt,pilot_name AS pilotName
    FROM sessions JOIN accounts ON accounts.id=sessions.account_id
    WHERE token_hash=? AND expires>?`);
  const revoke = db.prepare('DELETE FROM sessions WHERE token_hash=?');
  const update = db.prepare(`UPDATE accounts SET revision=revision+1,updated_at=?,pilot_name=?,backup=?
    WHERE id=? AND revision=?`);
  const read = db.prepare('SELECT backup FROM accounts WHERE id=?');

  // Never hold the write lock during password hashing. A failed session
  // insert must also roll back creation of its new account.
  function startSession(getAccount) {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const account = getAccount();
      if (account) {
        prune.run(now);
        issue.run(digest(token), account.id, now + lifetime);
      }
      db.exec('COMMIT');
      return account ? token : null;
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK');
      throw error;
    }
  }

  return {
    async register(username, password) {
      const salt = randomBytes(16);
      const hash = await passwordHash(password, salt);
      return startSession(() => add.get(username, salt, hash));
    },
    async login(username, password) {
      const account = find.get(username);
      // Keep the same expensive work for unknown accounts.
      const hash = await passwordHash(password, account?.salt ?? randomBytes(16));
      if (!timingSafeEqual(hash, account?.password_hash ?? Buffer.alloc(32)) || !account) return null;
      return startSession(() => account);
    },
    session(token) {
      if (!validToken(token)) return null;
      const row = lookup.get(digest(token), Date.now());
      return row ? { ...row } : null;
    },
    logout(token) {
      if (validToken(token)) revoke.run(digest(token));
    },
    save(id, expectedRevision, backup) {
      if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) return false;
      return update.run(Date.now(), backup.name, JSON.stringify(backup), id, expectedRevision).changes === 1;
    },
    load(id) {
      const raw = read.get(id)?.backup;
      return raw == null ? null : JSON.parse(raw);
    },
    close() { db.close(); },
  };
}

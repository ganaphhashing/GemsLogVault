import * as SQLite from 'expo-sqlite';
import * as Crypto from 'expo-crypto';
import { computeHMAC } from './crypto';

export interface Wallet { balance: number; reserved: number; }
export interface House { id: number; name: string; description: string; theme_index: number; created_at: number; }
// Note: The 'description' field was added via migration below
export interface Gem {
  id: number; house_id: number; gem_index: number; name: string;
  description: string; status: 'draft' | 'active' | 'stopped';
  amount: number; frequency: 'daily' | 'weekly' | 'monthly' | 'select_days';
  frequency_details: string;
  start_date: string; start_time: string; notes: string; legacy_balance: number;
  committed_at: number | null; created_at: number; updated_at: number;
  is_frequency_on: number;
  frequency_type: string;
  custom_interval_days: number;
  is_alarm_on: number;
  alarm_sound_index: number;
  is_pinned: number;
  sort_order: number;
  edit_count: number;
  // Phase 10 — quantity & penalty
  quantity: number;
  unit_label: string;
  penalty_amount: number;
  penalty_quantity: number;
  // Phase 11 — trend line toggle
  is_trend_on: number;
  // UUID — logical primary key for notifications & future sync
  gem_uuid: string;
  // Phase 15 — credit balance persistence
  legacy_credit_balance: number;
  // Phase 13 — Universal Measurement & Dual-Channel
  is_financial: number;
  ch1_enabled: number;
  ch1_label: string;
  ch1_target: number;
  ch2_enabled: number;
  ch2_label: string;
  ch2_target: number;
  // Phase 26 — Flexible Skip Logic
  skip_weekdays: string; // JSON array: [0,6] = skip Sun & Sat
  skip_occurrences: string; // JSON object: {"1": [2,4]} = skip 2nd/4th Mon
  // Phase 27 — Step Counter Tracker
  is_step_tracker: number;
  step_start_timestamp: string; // ISO datetime: when tracking anchors ("Counting since")
}
export interface GemLog {
  id: number; gem_id: number; log_date: string; amount: number; notes: string;
  log_status: string; created_at: number;
  // Phase 10
  quantity: number;
  penalty_amount: number;
  penalty_quantity: number;
  adjustment: number;
  // Phase 13 — dual-channel measurement values
  val1: number;
  val2: number;
  // Phase 14 — credit ledger
  credit_amount: number;
  // Phase 15 — parallel logging type
  log_type: string; // 'status' | 'credit'
  // Phase 17 — snapshots for reporting
  balance_snapshot?: number;
  credit_snapshot?: number;
}
export interface AuditEntry { id: number; gem_id: number; action: string; details: string; timestamp: number; }

// ── Phase 28 — Block-Based Wallet Ledger ──────────────────────────────────────
export interface BarPurchase {
  purchase_id: number;
  block_size: number;
  remaining_bars: number;
  purchase_timestamp: number; // ms epoch
  expiry_date: number;        // ms epoch (3 years after purchase)
  integrity_hash: string;     // HMAC-SHA256 over block fields
}
export interface BarForfeited {
  id: number;
  purchase_id: number;
  forfeited_amount: number;
  reason: string; // 'expired' | 'backup_export' | 'security_violation'
  timestamp: number;
}

let _db: SQLite.SQLiteDatabase | null = null;
// Promise cache: serializes concurrent getDB() callers so initDB() — and
// especially the one-time migrations inside it (e.g., wallet-balance →
// bar_purchases seeding) — never run twice in parallel. Without this lock,
// the Global Step Provider, AppContext, and Splash screen racing to call
// getDB() on cold-start would each pass the `blockCount === 0` guard and
// insert a duplicate block, producing the "3× 10-bar" (30 bars) bug.
let _dbInitPromise: Promise<SQLite.SQLiteDatabase> | null = null;

export async function getDB(): Promise<SQLite.SQLiteDatabase> {
  if (_db) return _db;
  if (_dbInitPromise) return _dbInitPromise;
  _dbInitPromise = (async () => {
    const handle = await SQLite.openDatabaseAsync('gemslogvault.db');
    await initDB(handle);
    _db = handle;
    return handle;
  })();
  try {
    return await _dbInitPromise;
  } finally {
    // Release the promise reference so the lock only applies to the *first*
    // successful init. Subsequent callers hit the `_db` fast-path.
    _dbInitPromise = null;
  }
}

async function initDB(db: SQLite.SQLiteDatabase) {
  await db.execAsync(`PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`);
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS wallet (
      id INTEGER PRIMARY KEY DEFAULT 1,
      balance INTEGER NOT NULL DEFAULT 50,
      reserved INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS houses (
      id INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      theme_index INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS gems (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      house_id INTEGER NOT NULL,
      gem_index INTEGER NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft',
      amount REAL NOT NULL DEFAULT 0,
      frequency TEXT NOT NULL DEFAULT 'monthly',
      frequency_details TEXT NOT NULL DEFAULT '',
      start_date TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      legacy_balance REAL NOT NULL DEFAULT 0,
      committed_at INTEGER,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      FOREIGN KEY (house_id) REFERENCES houses(id)
    );
    CREATE TABLE IF NOT EXISTS gem_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gem_id INTEGER NOT NULL,
      log_date TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      FOREIGN KEY (gem_id) REFERENCES gems(id) ON DELETE CASCADE
    );
    CREATE TABLE IF NOT EXISTS audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      gem_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      details TEXT NOT NULL DEFAULT '',
      timestamp INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS metadata (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);
  await db.runAsync('INSERT OR IGNORE INTO wallet (id, balance, reserved) VALUES (1, 10, 0)');
  // Schema migration: add frequency_details for existing databases
  try {
    await db.execAsync(`ALTER TABLE gems ADD COLUMN frequency_details TEXT NOT NULL DEFAULT ''`);
  } catch { /* Column already exists — safe to ignore */ }
  // Schema migration: add description to houses table
  try {
    await db.execAsync(`ALTER TABLE houses ADD COLUMN description TEXT NOT NULL DEFAULT ''`);
  } catch { /* Column already exists — safe to ignore */ }
  // Schema migration: advanced gem fields
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN start_time TEXT NOT NULL DEFAULT '09:00'`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN is_frequency_on INTEGER NOT NULL DEFAULT 1`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN frequency_type TEXT NOT NULL DEFAULT 'month'`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN custom_interval_days INTEGER NOT NULL DEFAULT 14`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN is_alarm_on INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN alarm_sound_index INTEGER NOT NULL DEFAULT 1`); } catch {}
  // One-time migration: move all draft gems to active (clean system)
  try { await db.execAsync(`UPDATE gems SET status='active', committed_at=COALESCE(committed_at, created_at) WHERE status='draft'`); } catch {}
  // Schema migration: log_status for tri-state checkbox
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN log_status TEXT NOT NULL DEFAULT 'completed'`); } catch {}
  // Schema migration: pinning, sort order, edit tracking
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN is_pinned INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN edit_count INTEGER NOT NULL DEFAULT 0`); } catch {}
  // Release reserved bars left over from the old Draft system
  await db.runAsync(
    `UPDATE wallet SET reserved = 0 WHERE reserved > 0 AND (SELECT COUNT(*) FROM gems WHERE status = 'draft') = 0`
  );
  // Phase 10 — quantity & penalty fields on gems
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN quantity REAL NOT NULL DEFAULT 1.0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN unit_label TEXT NOT NULL DEFAULT ''`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN penalty_amount REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN penalty_quantity REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN is_trend_on INTEGER NOT NULL DEFAULT 1`); } catch {}
  // Phase 12 — UUID logical key for notifications & future sync
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN gem_uuid TEXT NOT NULL DEFAULT ''`); } catch {}
  // Backfill any existing gems that don't have a UUID yet
  try {
    const rows = await db.getAllAsync<{ id: number }>(`SELECT id FROM gems WHERE gem_uuid = '' OR gem_uuid IS NULL`);
    for (const row of rows) {
      await db.runAsync(`UPDATE gems SET gem_uuid = ? WHERE id = ?`, [Crypto.randomUUID(), row.id]);
    }
  } catch { /* silent */ }
  // Phase 13 — Universal Measurement & Dual-Channel
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN is_financial INTEGER NOT NULL DEFAULT 1`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN ch1_enabled INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN ch1_label TEXT NOT NULL DEFAULT ''`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN ch1_target INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN ch2_enabled INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN ch2_label TEXT NOT NULL DEFAULT ''`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN ch2_target INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN val1 INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN val2 INTEGER NOT NULL DEFAULT 0`); } catch {}
  // Phase 10 — extra log fields
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN quantity REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN penalty_amount REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN penalty_quantity REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN adjustment REAL NOT NULL DEFAULT 0`); } catch {}
  // Phase 14 — Credit ledger
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN credit_amount REAL NOT NULL DEFAULT 0`); } catch {}
  // Phase 17 — Balance snapshot per log for FIFO computational context
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN balance_snapshot REAL NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN credit_snapshot REAL NOT NULL DEFAULT 0`); } catch {}
  // Phase 15 — Parallel logging (separate credit-type rows) + credit persistence
  try { await db.execAsync(`ALTER TABLE gem_logs ADD COLUMN log_type TEXT NOT NULL DEFAULT 'status'`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN legacy_credit_balance REAL NOT NULL DEFAULT 0`); } catch {}
  // Phase 26 — Flexible Skip Logic
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN skip_weekdays TEXT NOT NULL DEFAULT '[]'`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN skip_occurrences TEXT NOT NULL DEFAULT '{}'`); } catch {}
  // Phase 27 — Step Counter Tracker
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN is_step_tracker INTEGER NOT NULL DEFAULT 0`); } catch {}
  try { await db.execAsync(`ALTER TABLE gems ADD COLUMN step_start_timestamp TEXT NOT NULL DEFAULT ''`); } catch {}
  // Phase 28 — Block-Based Wallet Ledger tables
  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS bar_purchases (
      purchase_id INTEGER PRIMARY KEY AUTOINCREMENT,
      block_size INTEGER NOT NULL,
      remaining_bars INTEGER NOT NULL,
      purchase_timestamp INTEGER NOT NULL,
      expiry_date INTEGER NOT NULL,
      integrity_hash TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS bar_forfeited (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      purchase_id INTEGER NOT NULL,
      forfeited_amount INTEGER NOT NULL,
      reason TEXT NOT NULL DEFAULT 'expired',
      timestamp INTEGER NOT NULL
    );
  `);
  // Phase 28 — Migrate existing wallet.balance into a single legacy block (one-time)
  try {
    const blockCount = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) as cnt FROM bar_purchases');
    if ((blockCount?.cnt ?? 0) === 0) {
      const walletRow = await db.getFirstAsync<{ balance: number }>('SELECT balance FROM wallet WHERE id = 1');
      const existingBal = walletRow?.balance ?? 0;
      if (existingBal > 0) {
        const now = Date.now();
        const expiry = now + (3 * 365 * 24 * 60 * 60 * 1000);
        const ins = await db.runAsync(
          'INSERT INTO bar_purchases (block_size, remaining_bars, purchase_timestamp, expiry_date, integrity_hash) VALUES (?, ?, ?, ?, ?)',
          [existingBal, existingBal, now, expiry, '']
        );
        const pid = ins.lastInsertRowId;
        const hash = await computeHMAC(`${pid}|${existingBal}|${existingBal}|${now}|${expiry}`);
        await db.runAsync('UPDATE bar_purchases SET integrity_hash = ? WHERE purchase_id = ?', [hash, pid]);
      }
    }
  } catch { /* silent */ }
  // Phase 15 — One-time migration: create credit-type rows from existing credit_amount data
  try {
    const creditRows = await db.getAllAsync<{ id: number; gem_id: number; log_date: string; credit_amount: number; created_at: number }>(
      `SELECT id, gem_id, log_date, credit_amount, created_at FROM gem_logs WHERE credit_amount != 0 AND log_type = 'status'`
    );
    for (const row of creditRows) {
      const existingCredit = await db.getFirstAsync<{ id: number }>(
        `SELECT id FROM gem_logs WHERE gem_id = ? AND log_date = ? AND log_type = 'credit'`,
        [row.gem_id, row.log_date]
      );
      if (!existingCredit) {
        await db.runAsync(
          `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type, created_at) VALUES (?, ?, 0, '', 'credit', 0, 0, 0, 0, 0, 0, ?, 'credit', ?)`,
          [row.gem_id, row.log_date, row.credit_amount, row.created_at]
        );
      }
    }
  } catch { /* silent */ }
}

// ── Wallet ────────────────────────────────────────────────────────────────────
/**
 * Returns the effective wallet balance computed from the FPFC ledger.
 * `balance` = SUM(remaining_bars) for non-expired blocks.
 * `reserved` = value from the wallet row (still managed directly).
 */
export async function getWallet(): Promise<Wallet> {
  const db = await getDB();
  const sumRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COALESCE(SUM(remaining_bars), 0) as total FROM bar_purchases WHERE remaining_bars > 0 AND expiry_date > ?',
    [Date.now()]
  );
  const balance = sumRow?.total ?? 0;
  // Keep wallet.balance synced for backward compat with backup/export code
  await db.runAsync('UPDATE wallet SET balance = ? WHERE id = 1', [balance]);
  const walletRow = await db.getFirstAsync<{ reserved: number }>('SELECT reserved FROM wallet WHERE id = 1');
  return { balance, reserved: walletRow?.reserved ?? 0 };
}

/**
 * Updates only the `reserved` field. Balance is now derived from bar_purchases.
 * The `balance` parameter is kept for API compatibility but is intentionally ignored.
 */
export async function updateWallet(balance: number, reserved: number): Promise<void> {
  const db = await getDB();
  await db.runAsync('UPDATE wallet SET reserved = ? WHERE id = 1', [reserved]);
  await signDB();
}

// ── Phase 28: Block-Based Wallet Ledger helpers ───────────────────────────────

/** Compute HMAC signature for a purchase block. */
async function computeBlockHash(b: {
  purchase_id: number; block_size: number; remaining_bars: number;
  purchase_timestamp: number; expiry_date: number;
}): Promise<string> {
  return computeHMAC(`${b.purchase_id}|${b.block_size}|${b.remaining_bars}|${b.purchase_timestamp}|${b.expiry_date}`);
}

/** Move expired blocks to bar_forfeited (internal). */
async function expireBlocksInternal(db: SQLite.SQLiteDatabase): Promise<void> {
  const now = Date.now();
  const expired = await db.getAllAsync<BarPurchase>(
    'SELECT * FROM bar_purchases WHERE expiry_date <= ? AND remaining_bars > 0', [now]
  );
  for (const block of expired) {
    await db.runAsync(
      'INSERT INTO bar_forfeited (purchase_id, forfeited_amount, reason, timestamp) VALUES (?, ?, ?, ?)',
      [block.purchase_id, block.remaining_bars, 'expired', now]
    );
    await db.runAsync('UPDATE bar_purchases SET remaining_bars = 0 WHERE purchase_id = ?', [block.purchase_id]);
  }
}

/** FPFC: deduct `n` bars from the oldest non-expired blocks. Returns true if fully consumed. */
async function consumeBarsFromLedger(db: SQLite.SQLiteDatabase, n: number): Promise<boolean> {
  const now = Date.now();
  let remaining = n;
  const blocks = await db.getAllAsync<BarPurchase>(
    'SELECT * FROM bar_purchases WHERE remaining_bars > 0 AND expiry_date > ? ORDER BY purchase_timestamp ASC',
    [now]
  );
  for (const block of blocks) {
    if (remaining <= 0) break;
    const deduct = Math.min(block.remaining_bars, remaining);
    const newRemaining = block.remaining_bars - deduct;
    const newHash = await computeBlockHash({ ...block, remaining_bars: newRemaining });
    await db.runAsync(
      'UPDATE bar_purchases SET remaining_bars = ?, integrity_hash = ? WHERE purchase_id = ?',
      [newRemaining, newHash, block.purchase_id]
    );
    remaining -= deduct;
  }
  // Sync wallet.balance
  const sumRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COALESCE(SUM(remaining_bars), 0) as total FROM bar_purchases WHERE remaining_bars > 0 AND expiry_date > ?',
    [Date.now()]
  );
  await db.runAsync('UPDATE wallet SET balance = ? WHERE id = 1', [sumRow?.total ?? 0]);
  return remaining === 0;
}

// ── Phase 28: Exported ledger functions ──────────────────────────────────────

/** Get all purchase blocks ordered oldest-first (for UI and audit). */
export async function getAllPurchaseBlocks(): Promise<BarPurchase[]> {
  const db = await getDB();
  return db.getAllAsync<BarPurchase>(
    'SELECT * FROM bar_purchases ORDER BY purchase_timestamp ASC'
  );
}

/** Create a new purchase (or return) block and sign it. */
export async function createPurchaseBlock(amount: number): Promise<void> {
  const db = await getDB();
  const now = Date.now();
  const expiry = now + (3 * 365 * 24 * 60 * 60 * 1000); // 3 years
  const ins = await db.runAsync(
    'INSERT INTO bar_purchases (block_size, remaining_bars, purchase_timestamp, expiry_date, integrity_hash) VALUES (?, ?, ?, ?, ?)',
    [amount, amount, now, expiry, '']
  );
  const pid = ins.lastInsertRowId;
  const hash = await computeBlockHash({ purchase_id: pid, block_size: amount, remaining_bars: amount, purchase_timestamp: now, expiry_date: expiry });
  await db.runAsync('UPDATE bar_purchases SET integrity_hash = ? WHERE purchase_id = ?', [hash, pid]);
  // Sync wallet.balance
  const sumRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COALESCE(SUM(remaining_bars), 0) as total FROM bar_purchases WHERE remaining_bars > 0 AND expiry_date > ?',
    [Date.now()]
  );
  await db.runAsync('UPDATE wallet SET balance = ? WHERE id = 1', [sumRow?.total ?? 0]);
  await signDB();
}

/**
 * Verify HMAC integrity of every non-zero block.
 * Tampered blocks (hash mismatch) are zeroed and logged as 'security_violation'.
 */
export async function verifyLedgerIntegrity(): Promise<{ violations: number[] }> {
  const db = await getDB();
  const blocks = await db.getAllAsync<BarPurchase>(
    'SELECT * FROM bar_purchases WHERE remaining_bars > 0'
  );
  const violations: number[] = [];
  for (const block of blocks) {
    const expected = await computeBlockHash(block);
    if (expected !== block.integrity_hash) {
      violations.push(block.purchase_id);
      await db.runAsync(
        'INSERT INTO bar_forfeited (purchase_id, forfeited_amount, reason, timestamp) VALUES (?, ?, ?, ?)',
        [block.purchase_id, block.remaining_bars, 'security_violation', Date.now()]
      );
      await db.runAsync('UPDATE bar_purchases SET remaining_bars = 0 WHERE purchase_id = ?', [block.purchase_id]);
    }
  }
  if (violations.length > 0) {
    // Re-sync wallet.balance after zeroing tampered blocks
    const sumRow = await db.getFirstAsync<{ total: number }>(
      'SELECT COALESCE(SUM(remaining_bars), 0) as total FROM bar_purchases WHERE remaining_bars > 0 AND expiry_date > ?',
      [Date.now()]
    );
    await db.runAsync('UPDATE wallet SET balance = ? WHERE id = 1', [sumRow?.total ?? 0]);
  }
  return { violations };
}

/** Expire outdated blocks and sync wallet balance. */
export async function expireOldBlocks(): Promise<void> {
  const db = await getDB();
  await expireBlocksInternal(db);
  const sumRow = await db.getFirstAsync<{ total: number }>(
    'SELECT COALESCE(SUM(remaining_bars), 0) as total FROM bar_purchases WHERE remaining_bars > 0 AND expiry_date > ?',
    [Date.now()]
  );
  await db.runAsync('UPDATE wallet SET balance = ? WHERE id = 1', [sumRow?.total ?? 0]);
}

/**
 * DEBUG ONLY: Subtract 1 from remaining_bars WITHOUT updating integrity_hash.
 * Simulates a manual database edit to test tamper detection.
 */
export async function debugTamperBlock(purchaseId: number): Promise<void> {
  const db = await getDB();
  await db.runAsync(
    'UPDATE bar_purchases SET remaining_bars = MAX(0, remaining_bars - 1) WHERE purchase_id = ?',
    [purchaseId]
  );
  // Intentionally do NOT update integrity_hash — this breaks the signature
}

// ── Houses ────────────────────────────────────────────────────────────────────
export async function getHouses(): Promise<House[]> {
  const db = await getDB();
  return db.getAllAsync<House>('SELECT * FROM houses ORDER BY id ASC');
}

export function getSmallestHouseIndex(existing: number[]): number {
  for (let i = 1; i <= 15; i++) { if (!existing.includes(i)) return i; }
  return -1;
}

export async function createHouse(name: string, theme_index: number, description: string = ''): Promise<House | null> {
  const db = await getDB();
  const houses = await getHouses();
  if (houses.length >= 15) return null;
  const ids = houses.map(h => h.id);
  let nextId = 1;
  for (let i = 1; i <= 15; i++) { if (!ids.includes(i)) { nextId = i; break; } }
  const now = Date.now();
  await db.runAsync(
    'INSERT INTO houses (id, name, theme_index, description, created_at) VALUES (?, ?, ?, ?, ?)',
    [nextId, name, theme_index, description, now]
  );
  await signDB();
  return { id: nextId, name, description, theme_index, created_at: now };
}

export async function updateHouse(id: number, name: string, theme_index: number, description: string = ''): Promise<void> {
  const db = await getDB();
  await db.runAsync('UPDATE houses SET name = ?, theme_index = ?, description = ? WHERE id = ?', [name, theme_index, description, id]);
  await signDB();
}

export async function deleteHouse(id: number): Promise<{ success: boolean; message: string }> {
  const db = await getDB();
  const gems = await db.getAllAsync<{ id: number }>('SELECT id FROM gems WHERE house_id = ?', [id]);
  if (gems.length > 0) {
    return { success: false, message: `Cannot delete: ${gems.length} gem(s) still exist. Remove all gems first.` };
  }
  await db.runAsync('DELETE FROM houses WHERE id = ?', [id]);
  await signDB();
  return { success: true, message: 'House deleted.' };
}

export async function getHouse(id: number): Promise<House | null> {
  const db = await getDB();
  return db.getFirstAsync<House>('SELECT * FROM houses WHERE id = ? LIMIT 1', [id]);
}

// ── Gems ──────────────────────────────────────────────────────────────────────
export async function getGems(house_id: number): Promise<Gem[]> {
  const db = await getDB();
  return db.getAllAsync<Gem>(
    'SELECT * FROM gems WHERE house_id = ? ORDER BY COALESCE(committed_at, created_at) DESC',
    [house_id]
  );
}

export async function getGem(id: number): Promise<Gem | null> {
  const db = await getDB();
  return db.getFirstAsync<Gem>('SELECT * FROM gems WHERE id = ?', [id]);
}

/**
 * Returns a map of `house_id → gem count` for all houses in a single query.
 * Used by the home-screen House tabs to display "X / 50" pills without
 * spawning N round-trips. Counts every gem (active + archived); the cap
 * applies to total gem inventory per house.
 */
export async function getGemCountsByHouse(): Promise<Record<number, number>> {
  const db = await getDB();
  const rows = await db.getAllAsync<{ house_id: number; cnt: number }>(
    'SELECT house_id, COUNT(*) as cnt FROM gems GROUP BY house_id'
  );
  const out: Record<number, number> = {};
  for (const r of rows) out[r.house_id] = r.cnt;
  return out;
}

export async function getSmallestGemIndex(house_id: number): Promise<number> {
  const db = await getDB();
  const rows = await db.getAllAsync<{ gem_index: number }>(
    'SELECT gem_index FROM gems WHERE house_id = ? ORDER BY gem_index ASC',
    [house_id]
  );
  const indices = rows.map(r => r.gem_index);
  for (let i = 1; i <= 50; i++) { if (!indices.includes(i)) return i; }
  return -1;
}

export async function createActiveGem(
  house_id: number, gemIndex: number, name: string, description: string,
  amount: number, startDate: string, startTime: string,
  isFrequencyOn: number, frequencyType: string, frequencyDetails: string,
  customIntervalDays: number, isAlarmOn: number, alarmSoundIndex: number, notes: string,
  quantity = 1.0, unitLabel = '', penaltyAmount = 0, penaltyQuantity = 0, isTrendOn = 1,
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
  skipWeekdays = '[]', skipOccurrences = '{}',
  isStepTracker = 0, stepStartTimestamp = ''
): Promise<{ gem: Gem | null; error?: string }> {
  const db = await getDB();
  const wallet = await getWallet();
  if (wallet.balance < 1) return { gem: null, error: 'Not enough Bars. Purchase more in Wallet.' };
  const legacyFreq = frequencyType === 'day' ? 'daily' : frequencyType === 'week' ? 'weekly' : 'monthly';
  await consumeBarsFromLedger(db, 1); // FPFC deduction
  const now = Date.now();
  const gemUuid = Crypto.randomUUID();
  const result = await db.runAsync(
    `INSERT INTO gems (house_id, gem_index, name, description, status, amount,
     frequency, frequency_details, start_date, start_time, notes, legacy_balance, committed_at, created_at, updated_at,
     is_frequency_on, frequency_type, custom_interval_days, is_alarm_on, alarm_sound_index,
     quantity, unit_label, penalty_amount, penalty_quantity, is_trend_on, gem_uuid,
     is_financial, ch1_enabled, ch1_label, ch1_target, ch2_enabled, ch2_label, ch2_target,
     skip_weekdays, skip_occurrences, is_step_tracker, step_start_timestamp)
     VALUES (?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [house_id, gemIndex, name, description, amount, legacyFreq, frequencyDetails,
     startDate, startTime, notes, now, now, now,
     isFrequencyOn, frequencyType, customIntervalDays, isAlarmOn, alarmSoundIndex,
     quantity, unitLabel, penaltyAmount, penaltyQuantity, isTrendOn, gemUuid,
     isFinancial, ch1Enabled, ch1Label, ch1Target, ch2Enabled, ch2Label, ch2Target,
     skipWeekdays, skipOccurrences, isStepTracker, stepStartTimestamp]
  );
  const gem = await getGem(result.lastInsertRowId);
  await addAudit(result.lastInsertRowId, 'created', `Created Active: ${name} | Freq: ${frequencyType} | Alarm: ${isAlarmOn ? 'on' : 'off'}`);
  await signDB();
  return { gem };
}

export async function createDraftGem(
  house_id: number, name: string, description: string,
  amount: number, frequency: 'daily' | 'weekly' | 'monthly' | 'select_days',
  frequency_details: string, start_date: string, notes: string
): Promise<{ gem: Gem | null; error?: string }> {
  const db = await getDB();
  // Check gem slot
  const gemIndex = await getSmallestGemIndex(house_id);
  if (gemIndex === -1) return { gem: null, error: 'House is full (50 gems max).' };
  // Reserve 1 bar via FPFC deduction
  const wallet = await getWallet();
  if (wallet.balance < 1) return { gem: null, error: 'Not enough Bars. Purchase more in Wallet.' };
  const db2 = await getDB();
  await consumeBarsFromLedger(db2, 1);
  await db2.runAsync('UPDATE wallet SET reserved = ? WHERE id = 1', [wallet.reserved + 1]);
  const now = Date.now();
  const result = await db.runAsync(
    `INSERT INTO gems (house_id, gem_index, name, description, status, amount, frequency, frequency_details, start_date, notes, legacy_balance, committed_at, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'draft', ?, ?, ?, ?, ?, 0, NULL, ?, ?)`,
    [house_id, gemIndex, name, description, amount, frequency, frequency_details, start_date, notes, now, now]
  );
  const gem = await getGem(result.lastInsertRowId);
  await addAudit(result.lastInsertRowId, 'created', `Draft created: ${name}`);
  await signDB();
  return { gem };
}

export async function commitDraftGem(id: number): Promise<void> {
  const db = await getDB();
  const now = Date.now();
  await db.runAsync(
    `UPDATE gems SET status = 'active', committed_at = ?, updated_at = ? WHERE id = ?`,
    [now, now, id]
  );
  // Consume reserved bar
  const wallet = await getWallet();
  await updateWallet(wallet.balance, Math.max(0, wallet.reserved - 1));
  await addAudit(id, 'committed', 'Draft committed to Active');
  await signDB();
}

export async function cancelDraftGem(id: number): Promise<void> {
  const db = await getDB();
  // Return reserved bar — create a 1-bar return block in the ledger
  const wallet = await getWallet();
  await createPurchaseBlock(1);
  await db.runAsync('UPDATE wallet SET reserved = ? WHERE id = 1', [Math.max(0, wallet.reserved - 1)]);
  await db.runAsync('DELETE FROM gems WHERE id = ?', [id]);
  await signDB();
}

export async function editGem(
  id: number, name: string, description: string,
  amount: number, startDate: string, startTime: string,
  isFrequencyOn: number, frequencyType: string, frequencyDetails: string,
  customIntervalDays: number, isAlarmOn: number, alarmSoundIndex: number, notes: string,
  quantity = 1.0, unitLabel = '', penaltyAmount = 0, penaltyQuantity = 0, isTrendOn = 1,
  isFinancial = 1, ch1Enabled = 0, ch1Label = '', ch1Target = 0,
  ch2Enabled = 0, ch2Label = '', ch2Target = 0,
  skipWeekdays = '[]', skipOccurrences = '{}',
  isStepTracker = 0, stepStartTimestamp = ''
): Promise<{ success: boolean; error?: string }> {
  const wallet = await getWallet();
  if (wallet.balance < 1) return { success: false, error: 'Not enough Bars to edit.' };
  const legacyFreq = frequencyType === 'day' ? 'daily' : frequencyType === 'week' ? 'weekly' : 'monthly';
  const db = await getDB();
  const now = Date.now();
  await db.runAsync(
    `UPDATE gems SET name=?, description=?, amount=?, frequency=?, frequency_details=?, start_date=?, start_time=?,
     is_frequency_on=?, frequency_type=?, custom_interval_days=?, is_alarm_on=?, alarm_sound_index=?, notes=?, updated_at=?,
     quantity=?, unit_label=?, penalty_amount=?, penalty_quantity=?, is_trend_on=?,
     is_financial=?, ch1_enabled=?, ch1_label=?, ch1_target=?, ch2_enabled=?, ch2_label=?, ch2_target=?,
     skip_weekdays=?, skip_occurrences=?, is_step_tracker=?, step_start_timestamp=?,
     status='active', edit_count = edit_count + 1 WHERE id=?`,
    [name, description, amount, legacyFreq, frequencyDetails, startDate, startTime,
     isFrequencyOn, frequencyType, customIntervalDays, isAlarmOn, alarmSoundIndex, notes, now,
     quantity, unitLabel, penaltyAmount, penaltyQuantity, isTrendOn,
     isFinancial, ch1Enabled, ch1Label, ch1Target, ch2Enabled, ch2Label, ch2Target,
     skipWeekdays, skipOccurrences, isStepTracker, stepStartTimestamp, id]
  );
  const dbE = await getDB();
  await consumeBarsFromLedger(dbE, 1);
  // System log: record the reactivation event with timestamp
  const today = new Date().toISOString().split('T')[0];
  const db2 = await getDB();
  await db2.runAsync(
    'INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, today, 0, `Gem edited & reactivated — ${name}`, 'system', 0, 0, 0, 0, Date.now()]
  );
  await addAudit(id, 'edited', `Name: ${name}, Amount: ₹${amount}, Qty: ${quantity}, Freq: ${frequencyType}`);
  await signDB();
  return { success: true };
}

// Phase 14 — Universal Search & House Migration
export interface GemWithHouse extends Gem {
  house_name: string;
  house_theme_index: number;
}

export async function getAllGemsWithHouse(): Promise<GemWithHouse[]> {
  const db = await getDB();
  return db.getAllAsync<GemWithHouse>(
    `SELECT g.*, h.name as house_name, h.theme_index as house_theme_index
     FROM gems g
     JOIN houses h ON g.house_id = h.id
     ORDER BY g.name ASC`
  );
}

export async function migrateGemHouse(
  gemId: number,
  newHouseId: number
): Promise<{ success: boolean; error?: string }> {
  const db = await getDB();
  const count = await db.getFirstAsync<{ c: number }>(
    'SELECT COUNT(*) as c FROM gems WHERE house_id = ?',
    [newHouseId]
  );
  if ((count?.c ?? 0) >= 50) return { success: false, error: 'Destination house is full (50 gems max).' };
  const newIndex = await getSmallestGemIndex(newHouseId);
  if (newIndex === -1) return { success: false, error: 'No available slot in destination house.' };
  await db.runAsync(
    'UPDATE gems SET house_id = ?, gem_index = ?, updated_at = ? WHERE id = ?',
    [newHouseId, newIndex, Date.now(), gemId]
  );
  await addAudit(gemId, 'migrated', `Moved to house ${newHouseId}`);
  await signDB();
  return { success: true };
}


export async function updateGemPin(id: number, isPinned: number): Promise<void> {
  const db = await getDB();
  await db.runAsync(`UPDATE gems SET is_pinned = ?, updated_at = ? WHERE id = ?`, [isPinned, Date.now(), id]);
  await signDB();
}

export async function updateGemSortOrders(updates: { id: number; sortOrder: number }[]): Promise<void> {
  const db = await getDB();
  for (const { id, sortOrder } of updates) {
    await db.runAsync(`UPDATE gems SET sort_order = ? WHERE id = ?`, [sortOrder, id]);
  }
  await signDB();
}

export async function stopGem(id: number): Promise<void> {
  const db = await getDB();
  const today = new Date().toISOString().split('T')[0];
  await db.runAsync(`UPDATE gems SET status='stopped', updated_at=? WHERE id=?`, [Date.now(), id]);
  await db.runAsync(
    'INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [id, today, 0, 'Gem paused / stopped', 'system', 0, 0, 0, 0, Date.now()]
  );
  await addAudit(id, 'stopped', 'Gem stopped');
  await signDB();
}

export async function renewGem(id: number): Promise<{ success: boolean; error?: string }> {
  const wallet = await getWallet();
  if (wallet.balance < 1) return { success: false, error: 'Not enough Bars to renew.' };
  const db = await getDB();
  await db.runAsync(`UPDATE gems SET status='active', updated_at=? WHERE id=?`, [Date.now(), id]);
  const dbR = await getDB();
  await consumeBarsFromLedger(dbR, 1);
  await addAudit(id, 'renewed', 'Gem renewed to Active');
  await signDB();
  return { success: true };
}

export async function deleteGem(id: number): Promise<void> {
  const db = await getDB();
  // If draft, return reserved bar
  const gem = await getGem(id);
  if (gem?.status === 'draft') {
    const wallet = await getWallet();
    // Return reserved bar as a 1-bar return block in the ledger
    await createPurchaseBlock(1);
    await db.runAsync('UPDATE wallet SET reserved = ? WHERE id = 1', [Math.max(0, wallet.reserved - 1)]);
  }
  await db.runAsync('DELETE FROM gem_logs WHERE gem_id = ?', [id]);
  await db.runAsync('DELETE FROM audit_log WHERE gem_id = ?', [id]);
  await db.runAsync('DELETE FROM gems WHERE id = ?', [id]);
  await signDB();
}

// ── Gem Logs ──────────────────────────────────────────────────────────────────
export async function getTodayLoggedGems(house_id: number): Promise<Set<number>> {
  const db = await getDB();
  const today = new Date().toISOString().split('T')[0];
  const rows = await db.getAllAsync<{ gem_id: number }>(
    `SELECT DISTINCT gl.gem_id FROM gem_logs gl INNER JOIN gems g ON g.id = gl.gem_id WHERE g.house_id = ? AND gl.log_date = ? AND (gl.log_type = 'status' OR gl.log_type IS NULL)`,
    [house_id, today]
  );
  return new Set(rows.map(r => r.gem_id));
}
export async function getLogsForGem(gem_id: number): Promise<GemLog[]> {
  const db = await getDB();
  return db.getAllAsync<GemLog>('SELECT * FROM gem_logs WHERE gem_id = ? ORDER BY log_date DESC', [gem_id]);
}

// Phase 28 — Step Tracker helpers
export async function getActiveGems(): Promise<Gem[]> {
  const db = await getDB();
  return db.getAllAsync<Gem>('SELECT * FROM gems WHERE status = ?', ['active']);
}

export async function getLogsForGemOnDate(gem_id: number, date: string): Promise<GemLog | null> {
  const db = await getDB();
  return db.getFirstAsync<GemLog>(
    `SELECT * FROM gem_logs WHERE gem_id = ? AND log_date = ? AND log_type = 'status' LIMIT 1`,
    [gem_id, date]
  );
}

export async function addGemLog(
  gem_id: number, log_date: string, amount: number, notes: string, log_status: string,
  val1 = 0, val2 = 0
): Promise<void> {
  const db = await getDB();
  const now = Date.now();
  await db.runAsync(
    `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, val1, val2, log_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'status', ?)`,
    [gem_id, log_date, amount, notes, log_status, val1, val2, now]
  );
  await signDB();
}

export async function getLogsForRange(gem_id: number, startDate: string, endDate: string): Promise<GemLog[]> {
  const db = await getDB();
  return db.getAllAsync<GemLog>(
    `SELECT * FROM gem_logs WHERE gem_id = ? AND log_date >= ? AND log_date <= ? ORDER BY log_date ASC`,
    [gem_id, startDate, endDate]
  );
}

export async function upsertGemLog(
  gem_id: number, log_date: string, amount: number, notes: string, log_status = 'completed',
  quantity = 0, penalty_amount = 0, penalty_quantity = 0, adjustment = 0,
  val1 = 0, val2 = 0, credit_amount = 0
): Promise<void> {
  const db = await getDB();
  const existing = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM gem_logs WHERE gem_id = ? AND log_date = ? AND log_type = 'status'`, [gem_id, log_date]
  );
  const now = Date.now();
  if (existing) {
    await db.runAsync(
      'UPDATE gem_logs SET amount = ?, notes = ?, log_status = ?, quantity = ?, penalty_amount = ?, penalty_quantity = ?, adjustment = ?, val1 = ?, val2 = ?, credit_amount = ?, created_at = ? WHERE id = ?',
      [amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, now, existing.id]
    );
  } else {
    await db.runAsync(
      `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'status', ?)`,
      [gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, now]
    );
  }
  await signDB();
  // Phase 17 — Compute and store balance_snapshot (running cost total up to and including this date)
  try {
    const gemMeta = await db.getFirstAsync<{ legacy_balance: number }>('SELECT legacy_balance FROM gems WHERE id = ?', [gem_id]);
    const amtRow = await db.getFirstAsync<{ total: number }>(
      `SELECT COALESCE(SUM(ABS(amount)), 0) as total FROM gem_logs WHERE gem_id = ? AND log_type = 'status' AND (log_status = 'completed' OR (log_status IN ('missed','cleared') AND amount != 0)) AND log_date <= ?`,
      [gem_id, log_date]
    );
    const balSnap = (gemMeta?.legacy_balance ?? 0) + (amtRow?.total ?? 0);
    await db.runAsync(
      `UPDATE gem_logs SET balance_snapshot = ? WHERE gem_id = ? AND log_date = ? AND log_type = 'status'`,
      [balSnap, gem_id, log_date]
    );
  } catch { /* silent — non-critical */ }
}

export async function getRecentLogs(gem_id: number, limit = 90): Promise<GemLog[]> {
  const db = await getDB();
  return db.getAllAsync<GemLog>(
    'SELECT * FROM gem_logs WHERE gem_id = ? ORDER BY log_date DESC LIMIT ?', [gem_id, limit]
  );
}

export async function getPeriodLogStatus(gem_id: number, startDate: string, endDate: string): Promise<'completed' | 'missed' | null> {
  const db = await getDB();
  const row = await db.getFirstAsync<{ log_status: string }>(
    `SELECT log_status FROM gem_logs WHERE gem_id = ? AND log_date >= ? AND log_date <= ?
     AND log_status != 'system' ORDER BY created_at DESC LIMIT 1`,
    [gem_id, startDate, endDate]
  );
  if (!row) return null;
  return row.log_status === 'missed' ? 'missed' : 'completed';
}

export async function deleteGemLogForDate(gem_id: number, log_date: string): Promise<void> {
  const db = await getDB();
  await db.runAsync('DELETE FROM gem_logs WHERE gem_id = ? AND log_date = ?', [gem_id, log_date]);
  await signDB();
}

// Deletes ONLY the status-type row — leaves credit row intact
export async function deleteStatusLogForDate(gem_id: number, log_date: string): Promise<void> {
  const db = await getDB();
  await db.runAsync("DELETE FROM gem_logs WHERE gem_id = ? AND log_date = ? AND log_type = 'status'", [gem_id, log_date]);
  await signDB();
}

export async function deleteGemLog(id: number): Promise<void> {
  const db = await getDB();
  await db.runAsync('DELETE FROM gem_logs WHERE id = ?', [id]);
  await signDB();
}

// Phase 27 — Deep Clone: copy all logs from sourceGemId → newGemId, insert audit remark, recalculate balance snapshots
export async function cloneGemLogs(sourceGemId: number, newGemId: number, sourceGemName: string, legacyBalance: number): Promise<void> {
  const db = await getDB();
  const now = Date.now();
  // Get all source logs ordered by date
  const sourceLogs = await db.getAllAsync<{
    log_date: string; amount: number; notes: string; log_status: string; log_type: string;
    quantity: number; penalty_amount: number; penalty_quantity: number; adjustment: number;
    val1: number; val2: number; credit_amount: number;
  }>(
    `SELECT log_date, amount, notes, log_status, log_type, quantity, penalty_amount, penalty_quantity,
     adjustment, val1, val2, credit_amount FROM gem_logs WHERE gem_id = ? ORDER BY log_date ASC, created_at ASC`,
    [sourceGemId]
  );

  // Copy each log into new gem
  for (const log of sourceLogs) {
    if (log.log_type === 'credit') {
      if ((log.credit_amount ?? 0) !== 0) {
        await db.runAsync(
          `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type, created_at)
           VALUES (?, ?, 0, '', 'credit', 0, 0, 0, 0, 0, 0, ?, 'credit', ?)`,
          [newGemId, log.log_date, log.credit_amount ?? 0, now]
        );
      }
    } else if (log.log_type === 'status' && log.log_status !== 'system') {
      await db.runAsync(
        `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'status', ?)`,
        [newGemId, log.log_date, log.amount, log.notes || '', log.log_status,
         log.quantity ?? 0, log.penalty_amount ?? 0, log.penalty_quantity ?? 0,
         log.adjustment ?? 0, log.val1 ?? 0, log.val2 ?? 0, log.credit_amount ?? 0, now]
      );
    }
  }

  // Insert audit remark for today's date
  const auditDate = new Date().toISOString().split('T')[0];
  const cloneDate = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const auditMsg = `Cloned from "${sourceGemName}" on ${cloneDate}`;
  await db.runAsync(
    `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, log_type, created_at)
     VALUES (?, ?, 0, ?, 'system', 'status', ?)`,
    [newGemId, auditDate, auditMsg, now]
  );

  // Recalculate balance_snapshot for all status logs in the new gem
  const statusLogs = await db.getAllAsync<{ id: number; amount: number; log_status: string }>(
    `SELECT id, amount, log_status FROM gem_logs WHERE gem_id = ? AND log_type = 'status'
     AND log_status NOT IN ('system') ORDER BY log_date ASC, created_at ASC`,
    [newGemId]
  );
  let running = legacyBalance;
  for (const l of statusLogs) {
    if (l.log_status === 'completed' || (Math.abs(l.amount) > 0 && (l.log_status === 'missed' || l.log_status === 'cleared'))) {
      running += Math.abs(l.amount);
    }
    await db.runAsync(`UPDATE gem_logs SET balance_snapshot = ? WHERE id = ?`, [running, l.id]);
  }
  await signDB();
}

// Phase 15 — Parallel credit log: upsert/delete a credit-type row independently
export async function upsertCreditLog(gem_id: number, log_date: string, credit_amount: number): Promise<void> {
  const db = await getDB();
  const existing = await db.getFirstAsync<{ id: number }>(
    `SELECT id FROM gem_logs WHERE gem_id = ? AND log_date = ? AND log_type = 'credit'`,
    [gem_id, log_date]
  );
  const now = Date.now();
  if (credit_amount === 0) {
    if (existing) { await db.runAsync('DELETE FROM gem_logs WHERE id = ?', [existing.id]); await signDB(); }
    return;
  }
  if (existing) {
    await db.runAsync('UPDATE gem_logs SET credit_amount = ?, created_at = ? WHERE id = ?', [credit_amount, now, existing.id]);
  } else {
    await db.runAsync(
      `INSERT INTO gem_logs (gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type, created_at) VALUES (?, ?, 0, '', 'credit', 0, 0, 0, 0, 0, 0, ?, 'credit', ?)`,
      [gem_id, log_date, credit_amount, now]
    );
  }
  await signDB();
  // Compute and store credit_snapshot (running credit total up to and including this log)
  if (credit_amount !== 0) {
    try {
      const gemMeta2 = await db.getFirstAsync<{ legacy_credit_balance: number }>('SELECT legacy_credit_balance FROM gems WHERE id = ?', [gem_id]);
      const creditRow = await db.getFirstAsync<{ total: number }>(
        `SELECT COALESCE(SUM(credit_amount), 0) as total FROM gem_logs WHERE gem_id = ? AND log_type = 'credit' AND log_date <= ?`,
        [gem_id, log_date]
      );
      const creditSnap = (gemMeta2?.legacy_credit_balance ?? 0) + (creditRow?.total ?? 0);
      await db.runAsync(
        `UPDATE gem_logs SET credit_snapshot = ? WHERE gem_id = ? AND log_date = ? AND log_type = 'credit'`,
        [creditSnap, gem_id, log_date]
      );
    } catch { /* silent — non-critical */ }
  }
}

// Phase 15 — Log count (all non-system entries) for Log Health display
export async function getLogCountForGem(gem_id: number): Promise<number> {
  const db = await getDB();
  const row = await db.getFirstAsync<{ count: number }>(
    `SELECT COUNT(*) as count FROM gem_logs WHERE gem_id = ? AND log_status != 'system'`,
    [gem_id]
  );
  return row?.count ?? 0;
}

export async function getLastLogCreatedAts(gem_ids: number[]): Promise<Record<number, number | null>> {
  if (gem_ids.length === 0) return {};
  const db = await getDB();
  const placeholders = gem_ids.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ gem_id: number; last_created_at: number }>(
    `SELECT gem_id, MAX(created_at) as last_created_at FROM gem_logs
     WHERE gem_id IN (${placeholders}) AND log_status != 'system' GROUP BY gem_id`,
    gem_ids
  );
  const result: Record<number, number | null> = {};
  for (const id of gem_ids) result[id] = null;
  for (const r of rows) result[r.gem_id] = r.last_created_at;
  return result;
}

export async function getLastLogDates(gem_ids: number[]): Promise<Record<number, string | null>> {
  if (gem_ids.length === 0) return {};
  const db = await getDB();
  const placeholders = gem_ids.map(() => '?').join(',');
  const rows = await db.getAllAsync<{ gem_id: number; last_date: string }>(
    `SELECT gem_id, MAX(log_date) as last_date FROM gem_logs WHERE gem_id IN (${placeholders}) GROUP BY gem_id`,
    gem_ids
  );
  const result: Record<number, string | null> = {};
  for (const id of gem_ids) result[id] = null;
  for (const r of rows) result[r.gem_id] = r.last_date;
  return result;
}

// ── Audit ─────────────────────────────────────────────────────────────────────
export async function addAudit(gem_id: number, action: string, details: string): Promise<void> {
  const db = await getDB();
  await db.runAsync(
    'INSERT INTO audit_log (gem_id, action, details, timestamp) VALUES (?, ?, ?, ?)',
    [gem_id, action, details, Date.now()]
  );
}

export async function getAudit(gem_id: number): Promise<AuditEntry[]> {
  const db = await getDB();
  return db.getAllAsync<AuditEntry>(
    'SELECT * FROM audit_log WHERE gem_id = ? ORDER BY timestamp DESC',
    [gem_id]
  );
}

// ── Metadata ──────────────────────────────────────────────────────────────────
export async function getMeta(key: string): Promise<string | null> {
  const db = await getDB();
  const row = await db.getFirstAsync<{ value: string }>('SELECT value FROM metadata WHERE key = ?', [key]);
  return row?.value ?? null;
}

export async function setMeta(key: string, value: string): Promise<void> {
  const db = await getDB();
  await db.runAsync('INSERT OR REPLACE INTO metadata (key, value) VALUES (?, ?)', [key, value]);
}

// ── HMAC Integrity ────────────────────────────────────────────────────────────
export async function signDB(): Promise<void> {
  try {
    const db = await getDB();
    const houses = await db.getAllAsync<{ id: number; name: string }>('SELECT id, name FROM houses');
    const gems = await db.getAllAsync<{ id: number; name: string; amount: number }>('SELECT id, name, amount FROM gems');
    const wallet = await getWallet();
    const payload = JSON.stringify({ houses, gems, wallet });
    const hmac = await computeHMAC(payload);
    await setMeta('db_hmac', hmac);
    await setMeta('db_signed_at', String(Date.now()));
  } catch { /* silent fail */ }
}

export async function verifyDB(): Promise<boolean> {
  try {
    const db = await getDB();
    const storedHmac = await getMeta('db_hmac');
    if (!storedHmac) return true; // first run
    const houses = await db.getAllAsync<{ id: number; name: string }>('SELECT id, name FROM houses');
    const gems = await db.getAllAsync<{ id: number; name: string; amount: number }>('SELECT id, name, amount FROM gems');
    const wallet = await getWallet();
    const payload = JSON.stringify({ houses, gems, wallet });
    const computed = await computeHMAC(payload);
    return computed === storedHmac;
  } catch { return false; }
}

// ── FIFO Purge ────────────────────────────────────────────────────────────────
export async function performFIFOPurge(): Promise<number> {
  const db = await getDB();
  let totalDeleted = 0;

  // ── Step 1: Per-gem 1,100 entry count limit (Count-based FIFO) ────────────
  // Count only Status + Credit rows (exclude system metadata)
  const overcrowdedGems = await db.getAllAsync<{ gem_id: number; count: number }>(
    `SELECT gem_id, COUNT(*) as count FROM gem_logs WHERE log_status != 'system' GROUP BY gem_id HAVING COUNT(*) > 1100`
  );
  for (const { gem_id, count } of overcrowdedGems) {
    const excessCount = count - 1100;
    const toDelete = await db.getAllAsync<{ id: number; amount: number; credit_amount: number; log_type: string }>(
      `SELECT id, amount, credit_amount, log_type FROM gem_logs WHERE gem_id = ? AND log_status != 'system' ORDER BY log_date ASC, created_at ASC LIMIT ?`,
      [gem_id, excessCount]
    );
    if (toDelete.length === 0) continue;
    // Snapshot amounts into carried-forward balances before deletion
    const amountSum = toDelete.filter(l => (l.log_type ?? 'status') !== 'credit').reduce((s, l) => s + (l.amount ?? 0), 0);
    const creditSum = toDelete.filter(l => (l.log_type ?? 'status') === 'credit').reduce((s, l) => s + (l.credit_amount ?? 0), 0);
    if (amountSum !== 0) await db.runAsync('UPDATE gems SET legacy_balance = legacy_balance + ? WHERE id = ?', [amountSum, gem_id]);
    if (creditSum !== 0) await db.runAsync('UPDATE gems SET legacy_credit_balance = legacy_credit_balance + ? WHERE id = ?', [creditSum, gem_id]);
    const ids = toDelete.map(l => l.id).join(',');
    await db.runAsync(`DELETE FROM gem_logs WHERE id IN (${ids})`);
    totalDeleted += toDelete.length;
  }

  // ── Step 2: 3-year rolling date-based purge (1,095 days) ──────────────────
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 1095);
  const cutoffStr = cutoff.toISOString().split('T')[0];

  const oldLogs = await db.getAllAsync<{ gem_id: number; amount: number; credit_amount: number; log_type: string }>(
    'SELECT gem_id, amount, credit_amount, log_type FROM gem_logs WHERE log_date < ?', [cutoffStr]
  );
  if (oldLogs.length > 0) {
    // Snapshot carried-forward balances before deletion
    const byGemAmount: Record<number, number> = {};
    const byGemCredit: Record<number, number> = {};
    for (const log of oldLogs) {
      if ((log.log_type ?? 'status') === 'credit') {
        byGemCredit[log.gem_id] = (byGemCredit[log.gem_id] || 0) + (log.credit_amount ?? 0);
      } else {
        byGemAmount[log.gem_id] = (byGemAmount[log.gem_id] || 0) + log.amount;
      }
    }
    for (const [gemId, total] of Object.entries(byGemAmount)) {
      await db.runAsync('UPDATE gems SET legacy_balance = legacy_balance + ? WHERE id = ?', [total, Number(gemId)]);
    }
    for (const [gemId, total] of Object.entries(byGemCredit)) {
      await db.runAsync('UPDATE gems SET legacy_credit_balance = legacy_credit_balance + ? WHERE id = ?', [total, Number(gemId)]);
    }
    await db.runAsync('DELETE FROM gem_logs WHERE log_date < ?', [cutoffStr]);
    totalDeleted += oldLogs.length;
  }

  if (totalDeleted > 0) await signDB();
  return totalDeleted;
}

// ── Full DB Export ────────────────────────────────────────────────────────────
export async function exportAllData(): Promise<object> {
  const db = await getDB();
  return {
    wallet: await db.getAllAsync('SELECT * FROM wallet'),
    houses: await db.getAllAsync('SELECT * FROM houses'),
    gems: await db.getAllAsync('SELECT * FROM gems'),
    gem_logs: await db.getAllAsync('SELECT * FROM gem_logs'),
    audit_log: await db.getAllAsync('SELECT * FROM audit_log'),
    metadata: await db.getAllAsync('SELECT * FROM metadata'),
    bar_purchases: await db.getAllAsync('SELECT * FROM bar_purchases'),
    bar_forfeited: await db.getAllAsync('SELECT * FROM bar_forfeited'),
  };
}

export async function importAllData(data: any): Promise<void> {
  const db = await getDB();
  // Clear existing
  await db.execAsync(`
    DELETE FROM audit_log; DELETE FROM gem_logs; DELETE FROM gems;
    DELETE FROM houses; DELETE FROM wallet; DELETE FROM metadata;
  `);
  // Restore wallet
  for (const row of (data.wallet || [])) {
    await db.runAsync('INSERT OR REPLACE INTO wallet (id, balance, reserved) VALUES (?, ?, ?)',
      [row.id, row.balance, row.reserved]);
  }
  // Restore houses
  for (const row of (data.houses || [])) {
    await db.runAsync('INSERT INTO houses (id, name, theme_index, description, created_at) VALUES (?, ?, ?, ?, ?)',
      [row.id, row.name, row.theme_index, row.description || '', row.created_at]);
  }
  // Restore gems
  for (const row of (data.gems || [])) {
    const gemUuid = row.gem_uuid || Crypto.randomUUID();
    await db.runAsync(
      `INSERT INTO gems (id, house_id, gem_index, name, description, status, amount, frequency, frequency_details,
       start_date, start_time, notes, legacy_balance, legacy_credit_balance, committed_at, created_at, updated_at,
       is_frequency_on, frequency_type, custom_interval_days, is_alarm_on, alarm_sound_index, gem_uuid,
       is_financial, ch1_enabled, ch1_label, ch1_target, ch2_enabled, ch2_label, ch2_target)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.house_id, row.gem_index, row.name, row.description, row.status,
       row.amount, row.frequency, row.frequency_details || '', row.start_date, row.start_time || '09:00',
       row.notes, row.legacy_balance, row.legacy_credit_balance ?? 0, row.committed_at, row.created_at, row.updated_at,
       row.is_frequency_on ?? 1, row.frequency_type || 'month', row.custom_interval_days ?? 14,
       row.is_alarm_on ?? 0, row.alarm_sound_index ?? 1, gemUuid,
       row.is_financial ?? 1, row.ch1_enabled ?? 0, row.ch1_label ?? '', row.ch1_target ?? 0,
       row.ch2_enabled ?? 0, row.ch2_label ?? '', row.ch2_target ?? 0]
    );
  }
  // Restore logs — include all Phase 15 columns for parallel logging preservation
  for (const row of (data.gem_logs || [])) {
    await db.runAsync(
      `INSERT INTO gem_logs (id, gem_id, log_date, amount, notes, log_status, quantity, penalty_amount, penalty_quantity, adjustment, val1, val2, credit_amount, log_type, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [row.id, row.gem_id, row.log_date, row.amount ?? 0, row.notes ?? '', row.log_status ?? 'completed',
       row.quantity ?? 0, row.penalty_amount ?? 0, row.penalty_quantity ?? 0, row.adjustment ?? 0,
       row.val1 ?? 0, row.val2 ?? 0, row.credit_amount ?? 0, row.log_type ?? 'status', row.created_at]
    );
  }
  // Restore audit
  for (const row of (data.audit_log || [])) {
    await db.runAsync('INSERT INTO audit_log (id, gem_id, action, details, timestamp) VALUES (?, ?, ?, ?, ?)',
      [row.id, row.gem_id, row.action, row.details, row.timestamp]);
  }
  // Restore bar_purchases ledger
  if (Array.isArray(data.bar_purchases)) {
    await db.runAsync('DELETE FROM bar_purchases');
    for (const row of data.bar_purchases) {
      await db.runAsync(
        'INSERT OR REPLACE INTO bar_purchases (purchase_id, block_size, remaining_bars, purchase_timestamp, expiry_date, integrity_hash) VALUES (?, ?, ?, ?, ?, ?)',
        [row.purchase_id, row.block_size, row.remaining_bars ?? 0, row.purchase_timestamp, row.expiry_date, row.integrity_hash ?? '']
      );
    }
  }
  // Restore forfeited log
  if (Array.isArray(data.bar_forfeited)) {
    await db.runAsync('DELETE FROM bar_forfeited');
    for (const row of data.bar_forfeited) {
      await db.runAsync(
        'INSERT OR REPLACE INTO bar_forfeited (id, purchase_id, forfeited_amount, reason, timestamp) VALUES (?, ?, ?, ?, ?)',
        [row.id, row.purchase_id, row.forfeited_amount, row.reason ?? 'expired', row.timestamp]
      );
    }
  }
  await signDB();
}

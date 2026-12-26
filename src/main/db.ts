import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type {
  AssetKind,
  CredentialStatus,
  OverviewCurrency,
  OverviewData,
  ProviderId,
  Settings,
  SnapshotPayload,
  UsagePoint,
} from '@shared/types';

export interface CredentialRow {
  id: string;
  provider_id: ProviderId;
  name: string;
  note: string;
  secret_ciphertext: string;
  key_last4: string;
  fields_json: string;
  kind: AssetKind;
  created_at: string;
  updated_at: string;
  last_checked_at: number | null;
  last_status: CredentialStatus;
  last_error: string | null;
}

let db: DatabaseSync | null = null;

function getDb(): DatabaseSync {
  if (!db) throw new Error('数据库尚未初始化');
  return db;
}

export function initDb(dbPath: string): void {
  mkdirSync(dirname(dbPath), { recursive: true });
  db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS credentials (
      id TEXT PRIMARY KEY,
      provider_id TEXT NOT NULL,
      name TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      secret_ciphertext TEXT NOT NULL,
      key_last4 TEXT NOT NULL DEFAULT '',
      fields_json TEXT NOT NULL DEFAULT '{}',
      kind TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      last_checked_at INTEGER,
      last_status TEXT NOT NULL DEFAULT 'unknown',
      last_error TEXT
    );
    CREATE TABLE IF NOT EXISTS snapshots (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      credential_id TEXT NOT NULL,
      ts INTEGER NOT NULL,
      data_json TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_snapshots_credential_ts ON snapshots(credential_id, ts);
    CREATE TABLE IF NOT EXISTS daily_usage (
      credential_id TEXT NOT NULL,
      date TEXT NOT NULL,
      unit TEXT NOT NULL,
      amount REAL NOT NULL DEFAULT 0,
      adjustment REAL NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (credential_id, date, unit)
    );
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  const columns = db.prepare('PRAGMA table_info(credentials)').all() as unknown as Array<{
    name: string;
  }>;
  if (!columns.some((column) => column.name === 'key_last4')) {
    db.exec("ALTER TABLE credentials ADD COLUMN key_last4 TEXT NOT NULL DEFAULT ''");
  }
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}

export function localDate(ts: number): string {
  return formatDate(new Date(ts));
}

function formatDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function listCredentialRows(): CredentialRow[] {
  return getDb()
    .prepare('SELECT * FROM credentials ORDER BY created_at ASC')
    .all() as unknown as CredentialRow[];
}

export function getCredentialRow(id: string): CredentialRow | null {
  const row = getDb().prepare('SELECT * FROM credentials WHERE id = ?').get(id);
  return (row as unknown as CredentialRow | undefined) ?? null;
}

export function insertCredentialRow(row: CredentialRow): void {
  getDb()
    .prepare(
      `INSERT INTO credentials
        (id, provider_id, name, note, secret_ciphertext, key_last4, fields_json, kind, created_at, updated_at, last_checked_at, last_status, last_error)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      row.id,
      row.provider_id,
      row.name,
      row.note,
      row.secret_ciphertext,
      row.key_last4,
      row.fields_json,
      row.kind,
      row.created_at,
      row.updated_at,
      row.last_checked_at,
      row.last_status,
      row.last_error,
    );
}

export type CredentialPatch = Partial<
  Pick<
    CredentialRow,
    | 'name'
    | 'note'
    | 'secret_ciphertext'
    | 'key_last4'
    | 'fields_json'
    | 'kind'
    | 'updated_at'
    | 'last_checked_at'
    | 'last_status'
    | 'last_error'
  >
>;

export function updateCredentialRow(id: string, patch: CredentialPatch): void {
  const keys = Object.keys(patch) as Array<keyof CredentialPatch>;
  if (keys.length === 0) return;
  const sets = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => patch[k] ?? null);
  getDb()
    .prepare(`UPDATE credentials SET ${sets} WHERE id = ?`)
    .run(...values, id);
}

export function deleteCredentialRow(id: string): void {
  const database = getDb();
  database.exec('BEGIN');
  try {
    database.prepare('DELETE FROM snapshots WHERE credential_id = ?').run(id);
    database.prepare('DELETE FROM daily_usage WHERE credential_id = ?').run(id);
    database.prepare('DELETE FROM credentials WHERE id = ?').run(id);
    database.exec('COMMIT');
  } catch (err) {
    database.exec('ROLLBACK');
    throw err;
  }
}

export function getLatestSnapshot(
  credentialId: string,
): { ts: number; payload: SnapshotPayload } | null {
  const row = getDb()
    .prepare(
      'SELECT ts, data_json FROM snapshots WHERE credential_id = ? ORDER BY ts DESC, id DESC LIMIT 1',
    )
    .get(credentialId) as unknown as { ts: number; data_json: string } | undefined;
  if (!row) return null;
  try {
    return { ts: row.ts, payload: JSON.parse(row.data_json) as SnapshotPayload };
  } catch {
    return null;
  }
}

function applyDelta(credentialId: string, date: string, unit: string, delta: number): void {
  if (!Number.isFinite(delta) || delta === 0) return;
  const usage = delta > 0 ? delta : 0;
  const adjustment = delta < 0 ? -delta : 0;
  getDb()
    .prepare(
      `INSERT INTO daily_usage (credential_id, date, unit, amount, adjustment, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(credential_id, date, unit) DO UPDATE SET
         amount = amount + excluded.amount,
         adjustment = adjustment + excluded.adjustment,
         updated_at = excluded.updated_at`,
    )
    .run(credentialId, date, unit, usage, adjustment, new Date().toISOString());
}

export function insertSnapshot(credentialId: string, ts: number, payload: SnapshotPayload): void {
  const prev = getLatestSnapshot(credentialId);
  getDb()
    .prepare('INSERT INTO snapshots (credential_id, ts, data_json) VALUES (?, ?, ?)')
    .run(credentialId, ts, JSON.stringify(payload));
  if (!prev) return;

  const date = localDate(ts);
  const prevMoney = prev.payload.money;
  const curMoney = payload.money;
  if (curMoney && prevMoney && curMoney.currency === prevMoney.currency) {
    applyDelta(credentialId, date, curMoney.currency, prevMoney.totalCents - curMoney.totalCents);
  }

  const prevQuota = prev.payload.quota;
  const curQuota = payload.quota;
  if (curQuota && prevQuota && prevQuota.remaining !== null && curQuota.remaining !== null) {
    applyDelta(credentialId, date, 'tokens', prevQuota.remaining - curQuota.remaining);
  }
}

export function getDailyUsage(credentialId: string, unit: string, days: number): UsagePoint[] {
  const today = new Date();
  const dates: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    dates.push(formatDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() - i)));
  }
  const start = dates[0];
  const end = dates[dates.length - 1];
  const rows = getDb()
    .prepare(
      'SELECT date, amount FROM daily_usage WHERE credential_id = ? AND unit = ? AND date >= ? AND date <= ?',
    )
    .all(credentialId, unit, start, end) as unknown as Array<{ date: string; amount: number }>;
  const map = new Map(rows.map((r) => [r.date, Number(r.amount) || 0]));
  return dates.map((date) => ({ date, amount: map.get(date) ?? 0 }));
}

export function getOverview(): OverviewData {
  const rows = listCredentialRows().filter((r) => r.kind === 'money');
  const map = new Map<string, OverviewCurrency>();
  let excluded = 0;

  for (const row of rows) {
    if (row.last_status === 'error') {
      excluded += 1;
      continue;
    }
    const money = getLatestSnapshot(row.id)?.payload.money;
    if (!money) {
      excluded += 1;
      continue;
    }
    const currency = money.currency || 'CNY';
    const entry = map.get(currency) ?? {
      currency,
      totalCents: 0,
      toppedUpCents: 0,
      grantedCents: 0,
      accountCount: 0,
    };
    entry.totalCents += money.totalCents;
    entry.toppedUpCents += money.toppedUpCents;
    entry.grantedCents += money.grantedCents;
    entry.accountCount += 1;
    map.set(currency, entry);
  }

  return {
    balances: [...map.values()].sort((a, b) => b.totalCents - a.totalCents),
    includedAccounts: rows.length - excluded,
    excludedAccounts: excluded,
  };
}

const DEFAULT_SETTINGS: Settings = {
  pollIntervalSec: 60,
  theme: 'system',
  proxy: { enabled: false, url: '' },
};

export function getSettings(): Settings {
  const rows = getDb()
    .prepare('SELECT key, value FROM settings')
    .all() as unknown as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const poll = Number(map.get('pollIntervalSec'));
  const themeRaw = map.get('theme');
  const proxyEnabled = map.get('proxyEnabled') === 'true';
  const proxyUrl = (map.get('proxyUrl') ?? '').trim();

  return {
    pollIntervalSec: Number.isFinite(poll) && poll >= 5 && poll <= 86400 ? Math.round(poll) : DEFAULT_SETTINGS.pollIntervalSec,
    theme: themeRaw === 'light' || themeRaw === 'dark' ? themeRaw : 'system',
    proxy: { enabled: proxyEnabled, url: proxyUrl },
  };
}

export function saveSettings(next: Settings): Settings {
  const stmt = getDb().prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
  );
  stmt.run('pollIntervalSec', String(next.pollIntervalSec));
  stmt.run('theme', next.theme);
  stmt.run('proxyEnabled', String(Boolean(next.proxy.enabled)));
  stmt.run('proxyUrl', next.proxy.url.trim());
  return getSettings();
}

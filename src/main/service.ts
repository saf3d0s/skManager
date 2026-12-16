import { randomUUID } from 'node:crypto';
import type {
  ActionResult,
  AddCredentialInput,
  CredentialDetail,
  CredentialSummary,
  OverviewData,
  RefreshAllResult,
  RefreshOneResult,
  RevealResult,
  Settings,
  SnapshotPayload,
  UpdateCredentialInput,
  UsagePoint,
} from '@shared/types';
import * as db from './db';
import { decryptSecret, encryptSecret } from './crypto';
import { getProvider, listProviderMetas } from './providers';
import { broadcastDataChanged } from './events';

function parseJsonFields(json: string): Record<string, string> {
  try {
    const value = JSON.parse(json) as unknown;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      const out: Record<string, string> = {};
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (v !== null && v !== undefined) out[k] = String(v);
      }
      return out;
    }
  } catch {
    // ignore malformed fields
  }
  return {};
}

function last4Of(key: string): string {
  return key.slice(-4);
}

function toSummary(row: db.CredentialRow): CredentialSummary {
  const provider = getProvider(row.provider_id);
  const latest = db.getLatestSnapshot(row.id);
  return {
    id: row.id,
    providerId: row.provider_id,
    providerName: provider?.meta.displayName ?? row.provider_id,
    kind: row.kind,
    name: row.name,
    note: row.note,
    keyLast4: row.key_last4 ?? '',
    status: row.last_status,
    lastError: row.last_error,
    lastCheckedAt: row.last_checked_at,
    money: latest?.payload.money,
    quota: latest?.payload.quota,
  };
}

export async function backfillKeyLast4(): Promise<void> {
  let updated = false;
  for (const row of db.listCredentialRows()) {
    if (row.key_last4) continue;
    try {
      const key = await decryptSecret(row.secret_ciphertext);
      db.updateCredentialRow(row.id, { key_last4: last4Of(key) });
      updated = true;
    } catch {
      // 无法解密的旧数据跳过，等下次更新 Key 时补齐
    }
  }
  if (updated) broadcastDataChanged();
}

export function getProviderMetas() {
  return listProviderMetas();
}

export function listCredentials(): CredentialSummary[] {
  return db.listCredentialRows().map(toSummary);
}

export function getCredentialDetail(id: string): CredentialDetail {
  const row = db.getCredentialRow(id);
  if (!row) throw new Error('凭证不存在或已被删除');
  return {
    ...toSummary(row),
    fields: parseJsonFields(row.fields_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

type CustomMode = 'stored' | 'validate' | 'balance';

function customModeOf(fields: Record<string, string>): CustomMode {
  if ((fields.checkUrl ?? '').trim()) return 'validate';
  if ((fields.endpoint ?? '').trim()) return 'balance';
  return 'stored';
}

function desiredKindOf(providerId: string, metaKind: 'money' | 'quota' | 'verify' | 'stored', fields: Record<string, string>): { kind: 'money' | 'quota' | 'verify' | 'stored'; storageOnly: boolean } {
  if (providerId !== 'custom') return { kind: metaKind, storageOnly: false };
  const mode = customModeOf(fields);
  if (mode === 'validate') return { kind: 'verify', storageOnly: false };
  if (mode === 'stored') return { kind: 'stored', storageOnly: true };
  return { kind: metaKind, storageOnly: false };
}

function hasSnapshotData(payload: SnapshotPayload | null): payload is SnapshotPayload {
  return !!payload && (payload.money !== undefined || payload.quota !== undefined);
}

function validateCustomFields(providerId: string, fields: Record<string, string>): string | null {
  if (providerId !== 'custom') return null;
  const endpoint = (fields.endpoint ?? '').trim();
  const totalPath = (fields.totalPath ?? '').trim();
  const toppedUpPath = (fields.toppedUpPath ?? '').trim();
  const grantedPath = (fields.grantedPath ?? '').trim();
  const checkUrl = (fields.checkUrl ?? '').trim();
  const checkMethod = (fields.checkMethod ?? '').trim().toUpperCase();
  const checkBody = (fields.checkBody ?? '').trim();

  if (checkUrl) {
    if (endpoint || totalPath || toppedUpPath || grantedPath) {
      return '「校验有效性」与「查询余额」不能同时配置，请只保留一种方式';
    }
    let parsed: URL;
    try {
      parsed = new URL(checkUrl);
    } catch {
      return '校验接口地址格式无效，请填写 http:// 或 https:// 开头的地址';
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '校验接口地址仅支持 http:// 或 https://';
    }
    if (checkMethod && checkMethod !== 'GET' && checkMethod !== 'POST') {
      return '请求方式仅支持 GET 或 POST';
    }
    const method = checkMethod || 'GET';
    if (checkBody) {
      if (method === 'GET') return '请求体仅在 POST 请求方式下生效，请清空请求体或改用 POST';
      try {
        JSON.parse(checkBody);
      } catch {
        return '请求体不是有效的 JSON';
      }
    }
    return null;
  }

  if (checkMethod || checkBody) {
    return '填写请求方式或请求体前需先填写校验接口地址';
  }
  if (!endpoint && !totalPath) {
    if (toppedUpPath || grantedPath) {
      return '填写充值/赠送路径前需先填写接口地址与总余额字段路径';
    }
    return null;
  }
  if (!endpoint) return '请填写接口地址；若仅保管凭证，请同时留空接口地址与总余额字段路径';
  if (!totalPath) return '请填写总余额字段路径；若仅保管凭证，请同时留空接口地址与总余额字段路径';
  return null;
}

export async function addCredential(input: AddCredentialInput): Promise<ActionResult> {
  const provider = getProvider(input.providerId);
  if (!provider) return { ok: false, error: '不支持的供应商' };

  const name = input.name.trim();
  if (!name) return { ok: false, error: '请填写名称' };

  const apiKey = input.apiKey.trim();
  if (!apiKey) return { ok: false, error: '请填写 API Key' };

  const meta = provider.meta;
  const fields: Record<string, string> = {};
  for (const field of meta.fields) {
    const value = String(input.fields?.[field.name] ?? '').trim();
    if (field.required && !value) return { ok: false, error: `请填写${field.label}` };
    if (value) fields[field.name] = value;
  }

  const customError = validateCustomFields(meta.id, fields);
  if (customError) return { ok: false, error: customError };

  const { kind: desiredKind, storageOnly } = desiredKindOf(meta.id, meta.kind, fields);
  let payload: SnapshotPayload | null = null;
  if (!storageOnly) {
    try {
      payload = await provider.fetchPayload({ apiKey, fields });
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '校验失败' };
    }
  }

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const id = randomUUID();
  const secretCiphertext = await encryptSecret(apiKey);

  db.insertCredentialRow({
    id,
    provider_id: meta.id,
    name,
    note: input.note.trim(),
    secret_ciphertext: secretCiphertext,
    key_last4: last4Of(apiKey),
    fields_json: JSON.stringify(fields),
    kind: desiredKind,
    created_at: nowIso,
    updated_at: nowIso,
    last_checked_at: storageOnly ? null : now,
    last_status: storageOnly ? 'unknown' : 'ok',
    last_error: null,
  });
  if (hasSnapshotData(payload)) {
    db.insertSnapshot(id, now, payload);
  }
  broadcastDataChanged();

  return { ok: true, id };
}

export async function updateCredential(
  id: string,
  input: UpdateCredentialInput,
): Promise<ActionResult> {
  const row = db.getCredentialRow(id);
  if (!row) return { ok: false, error: '凭证不存在或已被删除' };

  const provider = getProvider(row.provider_id);
  if (!provider) return { ok: false, error: '不支持的供应商' };
  const meta = provider.meta;

  const name = input.name !== undefined ? input.name.trim() : row.name;
  if (!name) return { ok: false, error: '请填写名称' };
  const note = input.note !== undefined ? input.note.trim() : row.note;

  const oldFields = parseJsonFields(row.fields_json);
  let newFields = oldFields;
  let fieldsChanged = false;
  if (input.fields !== undefined) {
    const merged: Record<string, string> = {};
    for (const field of meta.fields) {
      const value = String(input.fields[field.name] ?? oldFields[field.name] ?? '').trim();
      if (field.required && !value) return { ok: false, error: `请填写${field.label}` };
      if (value) merged[field.name] = value;
    }
    newFields = merged;
    fieldsChanged = JSON.stringify(newFields) !== JSON.stringify(oldFields);
  }

  const customError = validateCustomFields(meta.id, newFields);
  if (customError) return { ok: false, error: customError };
  const { kind: desiredKind, storageOnly } = desiredKindOf(meta.id, meta.kind, newFields);

  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  let newSecret = row.secret_ciphertext;
  let newKeyLast4 = row.key_last4 ?? '';
  let newPayload: SnapshotPayload | null = null;
  let didFetch = false;

  const newKey = (input.apiKey ?? '').trim();
  if (newKey) {
    if (meta.autoRefresh && !storageOnly) {
      try {
        newPayload = await provider.fetchPayload({ apiKey: newKey, fields: newFields });
        newSecret = await encryptSecret(newKey);
        newKeyLast4 = last4Of(newKey);
        didFetch = true;
      } catch (err) {
        return { ok: false, error: err instanceof Error ? err.message : '校验失败' };
      }
    } else {
      newSecret = await encryptSecret(newKey);
      newKeyLast4 = last4Of(newKey);
    }
  }

  if (!didFetch && fieldsChanged && !storageOnly) {
    try {
      const fetchKey = meta.autoRefresh ? await decryptSecret(row.secret_ciphertext) : '';
      newPayload = await provider.fetchPayload({ apiKey: fetchKey, fields: newFields });
      if (meta.autoRefresh) didFetch = true;
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : '校验失败' };
    }
  }

  const patch: db.CredentialPatch = {
    name,
    note,
    secret_ciphertext: newSecret,
    key_last4: newKeyLast4,
    fields_json: JSON.stringify(newFields),
    kind: desiredKind,
    updated_at: nowIso,
  };
  if (storageOnly) {
    patch.last_checked_at = null;
    patch.last_status = 'unknown';
    patch.last_error = null;
  } else if (didFetch) {
    patch.last_checked_at = now;
    patch.last_status = 'ok';
    patch.last_error = null;
  }

  db.updateCredentialRow(id, patch);
  if (hasSnapshotData(newPayload)) {
    db.insertSnapshot(id, now, newPayload);
  }
  broadcastDataChanged();

  return { ok: true };
}

export function removeCredential(id: string): ActionResult {
  const row = db.getCredentialRow(id);
  if (!row) return { ok: false, error: '凭证不存在或已被删除' };
  db.deleteCredentialRow(id);
  broadcastDataChanged();
  return { ok: true };
}

export async function revealCredential(id: string): Promise<RevealResult> {
  try {
    const row = db.getCredentialRow(id);
    if (!row) return { ok: false, error: '凭证不存在或已被删除' };
    return { ok: true, key: await decryptSecret(row.secret_ciphertext) };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : '读取密钥失败' };
  }
}

export async function refreshCredential(id: string): Promise<RefreshOneResult> {
  const row = db.getCredentialRow(id);
  if (!row) return { ok: false, error: '凭证不存在或已被删除' };

  const provider = getProvider(row.provider_id);
  if (!provider) return { ok: false, error: '不支持的供应商' };
  if (!provider.meta.autoRefresh || row.kind === 'stored') return { ok: true };

  const now = Date.now();
  try {
    const apiKey = await decryptSecret(row.secret_ciphertext);
    const fields = parseJsonFields(row.fields_json);
    const payload = await provider.fetchPayload({ apiKey, fields });
    if (hasSnapshotData(payload)) {
      db.insertSnapshot(id, now, payload);
    }
    db.updateCredentialRow(id, {
      last_checked_at: now,
      last_status: 'ok',
      last_error: null,
      updated_at: new Date(now).toISOString(),
    });
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : '刷新失败';
    db.updateCredentialRow(id, {
      last_checked_at: now,
      last_status: 'error',
      last_error: message,
    });
    return { ok: false, error: message };
  }
}

let refreshInFlight: Promise<RefreshAllResult> | null = null;

export function refreshAll(): Promise<RefreshAllResult> {
  if (!refreshInFlight) {
    refreshInFlight = doRefreshAll().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function doRefreshAll(): Promise<RefreshAllResult> {
  const rows = db.listCredentialRows();
  let refreshed = 0;
  let failed = 0;
  for (const row of rows) {
    const provider = getProvider(row.provider_id);
    if (!provider?.meta.autoRefresh || row.kind === 'stored') continue;
    const result = await refreshCredential(row.id);
    if (result.ok) refreshed += 1;
    else failed += 1;
  }
  if (refreshed > 0 || failed > 0) {
    broadcastDataChanged();
  }
  return { ok: failed === 0, refreshed, failed };
}

export function getOverview(): OverviewData {
  return db.getOverview();
}

export function getDailyUsage(id: string, days: number): UsagePoint[] {
  const row = db.getCredentialRow(id);
  if (!row) return [];
  const clamped = Math.min(90, Math.max(1, Math.round(Number(days) || 7)));
  if (row.kind === 'money') {
    const latest = db.getLatestSnapshot(id)?.payload.money;
    const currency = latest?.currency ?? 'CNY';
    return db.getDailyUsage(id, currency, clamped);
  }
  return db.getDailyUsage(id, 'tokens', clamped);
}

export function getSettings(): Settings {
  return db.getSettings();
}

export function setSettings(patch: Partial<Settings>): Settings {
  const current = db.getSettings();
  const next: Settings = { ...current };

  if (patch.pollIntervalSec !== undefined) {
    const sec = Number(patch.pollIntervalSec);
    if (Number.isFinite(sec) && sec >= 5 && sec <= 86400) {
      next.pollIntervalSec = Math.round(sec);
    }
  }
  if (patch.theme === 'system' || patch.theme === 'light' || patch.theme === 'dark') {
    next.theme = patch.theme;
  }
  return db.saveSettings(next);
}

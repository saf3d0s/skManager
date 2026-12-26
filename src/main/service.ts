import { randomUUID } from 'node:crypto';
import type {
  ActionResult,
  AddCredentialInput,
  CredentialDetail,
  CredentialSummary,
  OverviewData,
  RefreshAllResult,
  RefreshOneResult,
  RefreshProgress,
  RevealResult,
  Settings,
  SnapshotPayload,
  UpdateCredentialInput,
  UsagePoint,
} from '@shared/types';
import * as db from './db';
import { decryptSecret, encryptSecret } from './crypto';
import { getProvider, listProviderMetas } from './providers';
import { broadcastDataChanged, broadcastRefreshProgress, scheduleDataChanged } from './events';
import { validateProxyUrl } from './net';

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
    models: latest?.payload.models,
  };
}

function validateApiKeyFormat(key: string): string | null {
  if (/^[A-Z][A-Z0-9_]*=[^=]/.test(key)) {
    return 'API Key 格式无效：请直接粘贴 Key，不要包含 NAME=value';
  }
  if (
    (key.startsWith('"') && key.endsWith('"')) ||
    (key.startsWith("'") && key.endsWith("'")) ||
    (key.startsWith('`') && key.endsWith('`'))
  ) {
    return 'API Key 格式无效：请去掉首尾引号后重试';
  }
  if (!/^[\x21-\x7E]+$/.test(key)) {
    return 'API Key 格式无效：仅支持可打印 ASCII 字符，不能包含空格或换行';
  }
  return null;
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
  const checkMode = (fields.checkMode ?? '').trim();
  if (
    (fields.checkUrl ?? '').trim() ||
    (fields.checkBaseUrl ?? '').trim() ||
    (fields.checkModel ?? '').trim() ||
    checkMode === 'models' ||
    checkMode === 'request'
  ) {
    return 'validate';
  }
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

function shouldStoreSnapshot(
  credentialId: string,
  payload: SnapshotPayload | null,
): payload is SnapshotPayload {
  if (!payload) return false;
  if (payload.money !== undefined || payload.quota !== undefined) return true;
  if (!payload.models) return false;
  const prev = db.getLatestSnapshot(credentialId)?.payload.models;
  return JSON.stringify(prev ?? []) !== JSON.stringify(payload.models);
}

function parseHttpUrlOrError(raw: string, label: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return `${label}格式无效，请填写 http:// 或 https:// 开头的地址`;
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return `${label}仅支持 http:// 或 https://`;
  }
  return null;
}

function validateCustomFields(providerId: string, fields: Record<string, string>): string | null {
  if (providerId !== 'custom') return null;
  const endpoint = (fields.endpoint ?? '').trim();
  const totalPath = (fields.totalPath ?? '').trim();
  const toppedUpPath = (fields.toppedUpPath ?? '').trim();
  const grantedPath = (fields.grantedPath ?? '').trim();
  const checkMode = (fields.checkMode ?? '').trim().toLowerCase();
  const checkProtocol = (fields.checkProtocol ?? '').trim();
  const checkBaseUrl = (fields.checkBaseUrl ?? '').trim();
  const checkModel = (fields.checkModel ?? '').trim();
  const checkUrl = (fields.checkUrl ?? '').trim();
  const checkMethod = (fields.checkMethod ?? '').trim().toUpperCase();
  const checkBody = (fields.checkBody ?? '').trim();

  if (checkMode && checkMode !== 'models' && checkMode !== 'request') {
    return '校验方式仅支持模型列表或自定义请求';
  }
  const isValidate =
    checkMode === 'models' ||
    checkMode === 'request' ||
    Boolean(checkBaseUrl) ||
    Boolean(checkModel) ||
    Boolean(checkUrl);

  const isModels = checkMode === 'models' || (!checkMode && Boolean(checkBaseUrl));
  if (checkProtocol) {
    if (!isModels) return '接口协议仅适用于模型列表校验';
    if (checkProtocol !== 'openai' && checkProtocol !== 'anthropic' && checkProtocol !== 'responses') {
      return '接口协议仅支持 OpenAI 兼容、OpenAI Responses 或 Anthropic 原生';
    }
  }

  if (!isValidate) {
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

  if (endpoint || totalPath || toppedUpPath || grantedPath) {
    return '「校验有效性」与「查询余额」不能同时配置，请只保留一种方式';
  }

  if (isModels) {
    if (checkUrl) return '「模型列表」与「自定义请求」不能同时配置，请只保留一种校验方式';
    if (!checkBaseUrl) return '请填写接口地址';
    return parseHttpUrlOrError(checkBaseUrl, '接口地址');
  }

  if (checkBaseUrl || checkModel) {
    return '「模型列表」与「自定义请求」不能同时配置，请只保留一种校验方式';
  }
  if (!checkUrl) {
    if (checkMode === 'request') return '请填写校验接口地址';
    if (checkMethod || checkBody) {
      return '填写请求方式或请求体前需先填写校验接口地址';
    }
    return null;
  }
  const urlError = parseHttpUrlOrError(checkUrl, '校验接口地址');
  if (urlError) return urlError;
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

const pendingAddKeys = new Set<string>();

export async function addCredential(input: AddCredentialInput): Promise<ActionResult> {
  const apiKey = input.apiKey.trim();
  if (!apiKey) return { ok: false, error: '请填写 API Key' };
  const keyFormatError = validateApiKeyFormat(apiKey);
  if (keyFormatError) return { ok: false, error: keyFormatError };
  if (pendingAddKeys.has(apiKey)) {
    return { ok: false, error: '此 API Key 正在添加中，请勿重复添加' };
  }

  pendingAddKeys.add(apiKey);
  try {
    for (const row of db.listCredentialRows()) {
      if (row.key_last4 && row.key_last4 !== last4Of(apiKey)) continue;
      let savedKey: string;
      try {
        savedKey = await decryptSecret(row.secret_ciphertext);
      } catch {
        return { ok: false, error: '无法读取已保存的密钥，暂时无法检查重复，请稍后重试' };
      }
      if (savedKey.trim() === apiKey) {
        const label = row.name.trim() || getProvider(row.provider_id)?.meta.displayName || '已有凭证';
        return { ok: false, error: `此 API Key 已存在（${label}），请勿重复添加` };
      }
    }
    return await saveNewCredential(input);
  } finally {
    pendingAddKeys.delete(apiKey);
  }
}

async function saveNewCredential(input: AddCredentialInput): Promise<ActionResult> {
  const provider = getProvider(input.providerId);
  if (!provider) return { ok: false, error: '不支持的供应商' };

  const name = input.name.trim();
  if (!name && input.providerId !== 'custom') return { ok: false, error: '请填写名称' };

  const apiKey = input.apiKey.trim();
  if (!apiKey) return { ok: false, error: '请填写 API Key' };
  const keyFormatError = validateApiKeyFormat(apiKey);
  if (keyFormatError) return { ok: false, error: keyFormatError };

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
  if (shouldStoreSnapshot(id, payload)) {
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
  if (!name && row.provider_id !== 'custom') return { ok: false, error: '请填写名称' };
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
    const keyFormatError = validateApiKeyFormat(newKey);
    if (keyFormatError) return { ok: false, error: keyFormatError };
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
  if (shouldStoreSnapshot(id, newPayload)) {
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

export async function searchCredentialIds(keyword: string): Promise<string[]> {
  const needle = String(keyword ?? '').trim().toLowerCase();
  if (needle.length < 4) return [];
  const ids: string[] = [];
  for (const row of db.listCredentialRows()) {
    try {
      const key = await decryptSecret(row.secret_ciphertext);
      if (key.toLowerCase().includes(needle)) ids.push(row.id);
    } catch {
      // 无法解密的旧数据跳过
    }
  }
  return ids;
}

const refreshTasks = new Map<string, Promise<RefreshOneResult>>();
const refreshQueue: Array<{ id: string; resolve: (result: RefreshOneResult) => void }> = [];
const activeOrigins = new Map<string, number>();
let activeRefreshes = 0;

function refreshOrigin(id: string): string {
  try {
    const row = db.getCredentialRow(id);
    const provider = row && getProvider(row.provider_id);
    return row && provider
      ? new URL(provider.refreshAddress(parseJsonFields(row.fields_json))).origin
      : 'invalid';
  } catch {
    // 无效地址仍交由供应商现有逻辑校验。
    return 'invalid';
  }
}

function drainRefreshQueue(): void {
  while (activeRefreshes < 5) {
    const index = refreshQueue.findIndex((task) => (activeOrigins.get(refreshOrigin(task.id)) ?? 0) < 2);
    if (index < 0) return;
    const [task] = refreshQueue.splice(index, 1);
    const origin = refreshOrigin(task.id);
    activeRefreshes += 1;
    activeOrigins.set(origin, (activeOrigins.get(origin) ?? 0) + 1);
    void doRefreshCredential(task.id)
      .catch((err): RefreshOneResult => ({ ok: false, error: err instanceof Error ? err.message : '刷新失败' }))
      .finally(() => {
        refreshTasks.delete(task.id);
        activeRefreshes -= 1;
        const remaining = (activeOrigins.get(origin) ?? 1) - 1;
        if (remaining) activeOrigins.set(origin, remaining);
        else activeOrigins.delete(origin);
        drainRefreshQueue();
      })
      .then(task.resolve);
  }
}

export function refreshCredential(id: string): Promise<RefreshOneResult> {
  const existing = refreshTasks.get(id);
  if (existing) return existing;
  let resolve!: (result: RefreshOneResult) => void;
  const promise = new Promise<RefreshOneResult>((done) => { resolve = done; });
  refreshTasks.set(id, promise);
  refreshQueue.push({ id, resolve });
  drainRefreshQueue();
  return promise;
}

async function doRefreshCredential(id: string): Promise<RefreshOneResult> {
  const row = db.getCredentialRow(id);
  if (!row) return { ok: false, error: '凭证不存在或已被删除' };

  const provider = getProvider(row.provider_id);
  if (!provider) return { ok: false, error: '不支持的供应商' };
  if (!provider.meta.autoRefresh || row.kind === 'stored') return { ok: true };

  const now = Date.now();
  try {
    const apiKey = await decryptSecret(row.secret_ciphertext);
    const fields = parseJsonFields(row.fields_json);
    if (!db.getCredentialRow(id)) return { ok: false, error: '凭证不存在或已被删除' };
    const payload = await provider.fetchPayload({ apiKey, fields });
    if (!db.getCredentialRow(id)) return { ok: false, error: '凭证不存在或已被删除' };
    if (shouldStoreSnapshot(id, payload)) {
      db.insertSnapshot(id, now, payload);
    }
    db.updateCredentialRow(id, {
      last_checked_at: now,
      last_status: 'ok',
      last_error: null,
      updated_at: new Date(now).toISOString(),
    });
    scheduleDataChanged();
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : '刷新失败';
    if (!db.getCredentialRow(id)) return { ok: false, error: '凭证不存在或已被删除' };
    db.updateCredentialRow(id, {
      last_checked_at: now,
      last_status: 'error',
      last_error: message,
    });
    scheduleDataChanged();
    return { ok: false, error: message };
  }
}

let refreshInFlight: Promise<RefreshAllResult> | null = null;
let refreshProgress: RefreshProgress = { running: false, total: 0, completed: 0, refreshed: 0, failed: 0 };

export function getRefreshProgress(): RefreshProgress {
  return { ...refreshProgress };
}

export function refreshAll(): Promise<RefreshAllResult> {
  if (!refreshInFlight) {
    refreshInFlight = doRefreshAll().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

async function doRefreshAll(): Promise<RefreshAllResult> {
  const rows = db.listCredentialRows().filter((row) =>
    getProvider(row.provider_id)?.meta.autoRefresh && row.kind !== 'stored',
  );
  refreshProgress = { running: true, total: rows.length, completed: 0, refreshed: 0, failed: 0 };
  broadcastRefreshProgress(getRefreshProgress());
  try {
    await Promise.all(rows.map(async (row) => {
      const result = await refreshCredential(row.id);
      refreshProgress.completed += 1;
      if (result.ok) refreshProgress.refreshed += 1;
      else refreshProgress.failed += 1;
      broadcastRefreshProgress(getRefreshProgress());
    }));
    const { refreshed, failed } = refreshProgress;
    return { ok: failed === 0, refreshed, failed };
  } finally {
    refreshProgress.running = false;
    broadcastRefreshProgress(getRefreshProgress());
    broadcastDataChanged();
  }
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
  if (patch.proxy !== undefined) {
    const enabled = Boolean(patch.proxy.enabled);
    const url = String(patch.proxy.url ?? '').trim();
    const proxyError = validateProxyUrl(url);
    if (proxyError) throw new Error(proxyError);
    next.proxy = { enabled, url };
  }
  return db.saveSettings(next);
}

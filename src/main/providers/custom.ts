import type { ProviderMeta, SnapshotPayload } from '@shared/types';
import { fetchWithProxy } from '../net';

export const customMeta: ProviderMeta = {
  id: 'custom',
  displayName: '自定义接口',
  kind: 'money',
  autoRefresh: true,
  apiKeyLabel: 'API Key',
  hint: '支持三种方式：仅保管（不发送请求）、校验有效性（通过接口判断订阅类 Key 是否有效）和查询余额（按 JSON 字段路径解析余额并计入总览）。默认携带 Authorization: Bearer <API Key>；模型列表校验支持 OpenAI Responses，也可选择 Anthropic 原生协议，改用 x-api-key 和 anthropic-version。',
  fields: [
    {
      name: 'endpoint',
      label: '接口地址（可选）',
      type: 'text',
      placeholder: '仅保管可留空；如 https://example.com/api/balance',
      required: false,
      wide: true,
    },
    {
      name: 'totalPath',
      label: '总余额字段路径（可选）',
      type: 'text',
      placeholder: '仅保管可留空；如 data.total_balance',
      required: false,
      wide: true,
    },
    {
      name: 'toppedUpPath',
      label: '充值余额路径（可选）',
      type: 'text',
      placeholder: '如 data.topped_up',
      required: false,
    },
    {
      name: 'grantedPath',
      label: '赠送余额路径（可选）',
      type: 'text',
      placeholder: '如 data.granted',
      required: false,
    },
    {
      name: 'currency',
      label: '币种（可选）',
      type: 'text',
      placeholder: '默认 CNY',
      required: false,
    },
    {
      name: 'checkMode',
      label: '校验方式',
      type: 'text',
      placeholder: 'models 或 request',
      required: false,
    },
    {
      name: 'checkProtocol',
      label: '接口协议',
      type: 'text',
      placeholder: 'openai、responses 或 anthropic，默认 openai',
      required: false,
    },
    {
      name: 'checkBaseUrl',
      label: '接口地址（Base URL）',
      type: 'text',
      placeholder: '如 https://api.example.com/v1，将自动请求 /models',
      required: false,
      wide: true,
    },
    {
      name: 'checkModel',
      label: '推理校验模型（可选）',
      type: 'text',
      placeholder: '留空自动尝试模型列表中的多个模型；填写后仅校验该模型',
      required: false,
      wide: true,
    },
    {
      name: 'checkUrl',
      label: '校验接口地址',
      type: 'text',
      placeholder: '如 https://api.example.com/v1/models',
      required: false,
      wide: true,
    },
    {
      name: 'checkMethod',
      label: '请求方式',
      type: 'text',
      placeholder: 'GET 或 POST，默认 GET',
      required: false,
    },
    {
      name: 'checkBody',
      label: '请求体 JSON（POST 可选）',
      type: 'text',
      placeholder: '如 {"model":"gpt-4o-mini","messages":[{"role":"user","content":"ping"}],"max_tokens":1}',
      required: false,
      wide: true,
    },
  ],
};

export function getByPath(data: unknown, path: string): unknown {
  const normalized = path.trim().replace(/\[(\d+)\]/g, '.$1');
  if (!normalized) return undefined;
  const keys = normalized.split('.').filter((key) => key.length > 0);
  let current: unknown = data;

  for (const key of keys) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const index = Number(key);
      if (!Number.isInteger(index) || index < 0 || index >= current.length) return undefined;
      current = current[index];
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return current;
}

function parseAmount(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string') return null;
  const matched = value.replace(/,/g, '').match(/[-+]?\d+(?:\.\d+)?/);
  if (!matched) return null;
  const amount = Number(matched[0]);
  return Number.isFinite(amount) ? amount : null;
}

function resolveAmount(data: unknown, path: string, label: string): number {
  const raw = getByPath(data, path);
  const amount = parseAmount(raw);
  if (amount === null) {
    throw new Error(`未在路径「${path}」读取到有效的${label}`);
  }
  return amount;
}

export function parseHttpUrl(raw: string, label: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${label}格式无效，请填写 http:// 或 https:// 开头的地址`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`${label}仅支持 http:// 或 https://`);
  }
  return url;
}

const MAX_MODELS_RESPONSE_BYTES = 4 * 1024 * 1024;

interface ModelEntry {
  id: string;
  serviceStatus: string | null;
  createdAt: number | null;
}

function readModelEntries(data: unknown): ModelEntry[] {
  const listing =
    data !== null && typeof data === 'object' ? (data as { data?: unknown; models?: unknown }) : null;
  let entries: Array<{ key?: string; raw: unknown }> = [];
  let fromModelsArray = false;

  if (Array.isArray(listing?.data)) {
    entries = listing.data.map((raw) => ({ raw }));
  } else if (Array.isArray(listing?.models)) {
    fromModelsArray = true;
    entries = listing.models.map((raw) => ({ raw }));
  } else if (listing?.models !== null && typeof listing?.models === 'object') {
    entries = Object.entries(listing.models as Record<string, unknown>)
      .filter(([, raw]) => raw !== null && typeof raw === 'object' && !Array.isArray(raw))
      .map(([key, raw]) => ({ key, raw }));
  } else {
    throw new Error('模型列表接口返回的 JSON 中没有有效的模型列表（需要 data 或 models 字段）');
  }

  const result: ModelEntry[] = [];
  const seen = new Set<string>();
  for (const { key, raw } of entries) {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const entry = raw as {
      id?: unknown;
      name?: unknown;
      supportedGenerationMethods?: unknown;
      service_status?: unknown;
      status?: unknown;
      serviceStatus?: unknown;
      created?: unknown;
      created_at?: unknown;
    };
    const methods = entry.supportedGenerationMethods;
    if (Array.isArray(methods) && !methods.includes('generateContent')) continue;
    let id: string | null = null;
    if (typeof entry.id === 'string' && entry.id.trim()) {
      id = entry.id.trim();
    } else if (typeof key === 'string' && key.trim()) {
      id = key.trim();
    } else if (typeof entry.name === 'string' && entry.name.trim()) {
      const name = entry.name.trim();
      id = name.startsWith('models/') ? name.slice('models/'.length) : name;
    }
    if (!id) continue;
    if (fromModelsArray && id.startsWith('models/')) id = id.slice('models/'.length);
    if (!id || seen.has(id)) continue;
    seen.add(id);

    let serviceStatus: string | null = null;
    for (const field of [entry.service_status, entry.status, entry.serviceStatus]) {
      if (typeof field === 'string' && field.trim()) {
        serviceStatus = field.trim();
        break;
      }
    }
    let createdAt: number | null = null;
    for (const field of [entry.created, entry.created_at]) {
      if (typeof field === 'number' && Number.isFinite(field)) {
        createdAt = field;
        break;
      }
    }
    result.push({ id, serviceStatus, createdAt });
  }
  if (result.length === 0) throw new Error('模型列表接口未返回任何可用模型');
  return result;
}

const MAX_INFERENCE_RESPONSE_CHARS = 2 * 1024 * 1024;
const MAX_ERROR_MESSAGE_CHARS = 300;
const NON_CHAT_MODEL_RE =
  /(embed|rerank|whisper|tts|speech|audio|image|video|moderation|guard|realtime|transcribe|translation|ocr|bge-|clip)/i;
const UNAVAILABLE_STATUS_RE = /unavailable|deprecated|retired|disabled|offline|deleted|maintenance/i;
const INFERENCE_MODEL_LIMIT = 5;

class InferenceRetryableError extends Error {}

function pickInferenceModels(entries: ModelEntry[]): string[] {
  const candidates = entries
    .filter((entry) => !entry.serviceStatus || !UNAVAILABLE_STATUS_RE.test(entry.serviceStatus))
    .filter((entry) => !NON_CHAT_MODEL_RE.test(entry.id))
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .map((entry) => entry.id);
  return [...new Set(candidates)].slice(0, INFERENCE_MODEL_LIMIT);
}

function extractInferenceError(status: number, text: string, model: string): string {
  const trimmed = text.trim();
  let code = '';
  let message = '';
  try {
    const parsed = JSON.parse(trimmed) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const obj = parsed as Record<string, unknown>;
      const errRaw = obj.error;
      if (errRaw && typeof errRaw === 'object' && !Array.isArray(errRaw)) {
        const err = errRaw as Record<string, unknown>;
        if (typeof err.code === 'string' || typeof err.code === 'number') code = String(err.code);
        if (!code && (typeof err.type === 'string' || typeof err.type === 'number')) {
          code = String(err.type);
        }
        if (typeof err.message === 'string') message = err.message;
      } else if (typeof errRaw === 'string') {
        message = errRaw;
      }
      if (!message && typeof obj.message === 'string') message = obj.message;
      if (!code && (typeof obj.code === 'string' || typeof obj.code === 'number')) {
        code = String(obj.code);
      }
    }
  } catch {
    message = trimmed;
  }
  if (!message) message = trimmed || '接口返回异常';
  const compact = message.replace(/\s+/g, ' ').trim();
  const clipped =
    compact.length > MAX_ERROR_MESSAGE_CHARS
      ? `${compact.slice(0, MAX_ERROR_MESSAGE_CHARS)}…`
      : compact;
  const tag = code ? `${model}，${status}，${code}` : `${model}，${status}`;
  return `推理校验失败（${tag}）：${clipped}`;
}

function checkProtocolOf(raw = ''): 'openai' | 'anthropic' | 'responses' {
  const protocol = raw.trim() || 'openai';
  if (protocol !== 'openai' && protocol !== 'anthropic' && protocol !== 'responses') {
    throw new Error('接口协议仅支持 OpenAI 兼容、OpenAI Responses 或 Anthropic 原生');
  }
  return protocol;
}

function responsesEndpoint(base: string, endpoint: 'models' | 'responses' | 'chat/completions'): string {
  const url = parseHttpUrl(base, '接口地址');
  const path = url.pathname.replace(/\/+$/, '').replace(/\/(models|responses|chat\/completions)$/, '');
  url.pathname = `${path || '/v1'}/${endpoint}`;
  return url.toString();
}

function anthropicEndpoint(base: string, endpoint: 'models' | 'messages'): string {
  const url = parseHttpUrl(base, '接口地址');
  let path = url.pathname.replace(/\/+$/, '').replace(/\/(models|messages)$/, '');
  if (!path.endsWith('/v1')) path += '/v1';
  url.pathname = `${path}/${endpoint}`;
  return url.toString();
}

function checkHeaders(key: string, protocol: 'openai' | 'anthropic' | 'responses'): Record<string, string> {
  return protocol === 'anthropic'
    ? { 'x-api-key': key, 'anthropic-version': '2023-06-01', Accept: 'application/json' }
    : { Authorization: `Bearer ${key}`, Accept: 'application/json' };
}

export async function verifyInference(
  apiKey: string,
  baseUrl: string,
  modelId: string,
  checkProtocol = 'openai',
): Promise<void> {
  const protocol = checkProtocolOf(checkProtocol);
  const key = apiKey.trim();
  const model = modelId.trim();
  if (!key) throw new Error('请填写 API Key');
  if (!model) throw new Error('请填写推理校验模型');
  const rawBase = baseUrl.trim();
  if (!rawBase) throw new Error('请填写接口地址');
  const base = rawBase.replace(/\/+$/, '');
  const endpoint = protocol === 'anthropic'
    ? anthropicEndpoint(base, 'messages')
    : protocol === 'responses'
      ? responsesEndpoint(base, 'responses')
      : responsesEndpoint(base, 'chat/completions');
  parseHttpUrl(endpoint, '接口地址');

  let res: Response;
  try {
    res = await fetchWithProxy(endpoint, {
      method: 'POST',
      headers: {
        ...checkHeaders(key, protocol),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(protocol === 'responses' ? {
        model,
        input: 'ping',
        max_output_tokens: 16,
        stream: false,
      } : {
        model,
        messages: [{ role: 'user', content: 'ping' }],
        max_tokens: 1,
        stream: false,
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error(`连接推理校验接口超时（模型 ${model}），请检查地址、模型和网络后重试`);
    }
    throw new Error(`无法连接推理校验接口（模型 ${model}），请检查地址和网络后重试`);
  }

  if (res.status === 401 || res.status === 403) {
    await res.body?.cancel().catch(() => {});
    throw new Error('API Key 无效或已失效（401）');
  }
  if (res.status === 429) {
    await res.body?.cancel().catch(() => {});
    throw new Error('请求过于频繁，已触发限流（429），稍后自动重试');
  }
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new InferenceRetryableError(extractInferenceError(res.status, text, model));
  }

  const text = await res.text();
  if (text.length > MAX_INFERENCE_RESPONSE_CHARS) {
    throw new Error('推理校验接口返回内容过大，已中止解析');
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`推理校验接口返回的内容不是有效 JSON（模型 ${model}）`);
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const errRaw = (data as Record<string, unknown>).error;
    if (errRaw !== undefined && errRaw !== null && errRaw !== false) {
      throw new InferenceRetryableError(extractInferenceError(200, text, model));
    }
  }
  if (protocol === 'responses') {
    const response = data as {
      object?: unknown;
      status?: unknown;
      output?: unknown;
      incomplete_details?: { reason?: unknown };
    } | null;
    const acceptedStatus = response?.status === 'completed' ||
      (response?.status === 'incomplete' && response.incomplete_details?.reason === 'max_output_tokens');
    if (!response || response.object !== 'response' || !Array.isArray(response.output) || !acceptedStatus) {
      throw new InferenceRetryableError(`推理校验接口未返回有效的 Responses 结果（模型 ${model}）`);
    }
  }
  if (protocol === 'anthropic') {
    const message = data as { type?: unknown; role?: unknown; content?: unknown } | null;
    if (!message || message.type !== 'message' || message.role !== 'assistant' || !Array.isArray(message.content)) {
      throw new Error(`推理校验接口未返回有效的 Anthropic 消息（模型 ${model}）`);
    }
  }
}

export async function verifyModelList(
  apiKey: string,
  fields: Record<string, string>,
): Promise<SnapshotPayload> {
  const key = apiKey.trim();
  if (!key) throw new Error('请填写 API Key');

  const rawBaseUrl = (fields.checkBaseUrl ?? '').trim();
  if (!rawBaseUrl) throw new Error('请填写接口地址');
  let protocol = checkProtocolOf(fields.checkProtocol);
  const base = rawBaseUrl.replace(/\/+$/, '');
  let modelsUrl = protocol === 'anthropic'
    ? anthropicEndpoint(base, 'models')
    : responsesEndpoint(base, 'models');
  parseHttpUrl(modelsUrl, '接口地址');

  let res: Response;
  try {
    res = await fetchWithProxy(modelsUrl, {
      method: 'GET',
      headers: checkHeaders(key, protocol),
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error('连接模型列表接口超时，请检查地址和网络后重试');
    }
    throw new Error('无法连接模型列表接口，请检查地址和网络后重试');
  }

  if (
    (res.status === 401 || res.status === 403 || res.status === 404) &&
    protocol === 'openai' &&
    !(fields.checkProtocol ?? '').trim()
  ) {
    await res.body?.cancel().catch(() => {});
    protocol = 'anthropic';
    modelsUrl = anthropicEndpoint(base, 'models');
    try {
      res = await fetchWithProxy(modelsUrl, {
        method: 'GET',
        headers: checkHeaders(key, protocol),
        signal: AbortSignal.timeout(10000),
      });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      if (name === 'TimeoutError' || name === 'AbortError') {
        throw new Error('连接模型列表接口超时，请检查地址和网络后重试');
      }
      throw new Error('无法连接模型列表接口，请检查地址和网络后重试');
    }
  }

  if (res.status === 401 || res.status === 403) {
    await res.body?.cancel().catch(() => {});
    throw new Error('API Key 无效或已失效（401）');
  }
  if (res.status === 429) {
    await res.body?.cancel().catch(() => {});
    throw new Error('请求过于频繁，已触发限流（429），稍后自动重试');
  }
  if (!res.ok) {
    await res.body?.cancel().catch(() => {});
    throw new Error(`模型列表接口返回异常（${res.status}）`);
  }

  const text = await res.text();
  if (text.length > MAX_MODELS_RESPONSE_BYTES) {
    throw new Error('模型列表接口返回内容过大，已中止解析');
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('模型列表接口返回的内容不是有效 JSON');
  }
  const entries = readModelEntries(data);
  const models = entries.map((entry) => entry.id);
  const configuredModel = (fields.checkModel ?? '').trim();
  const inferenceBase = protocol === 'openai' && base.endsWith('/models')
    ? base.slice(0, -'/models'.length)
    : base;
  const allowAnthropicFallback = !(fields.checkProtocol ?? '').trim() && protocol === 'openai';
  const verifyWithFallback = async (modelId: string): Promise<void> => {
    try {
      await verifyInference(key, inferenceBase, modelId, protocol);
    } catch (err) {
      if (!allowAnthropicFallback) throw err;
      await verifyInference(key, base, modelId, 'anthropic');
      protocol = 'anthropic';
    }
  };
  if (configuredModel) {
    await verifyWithFallback(configuredModel);
  } else {
    const candidates = pickInferenceModels(entries);
    let lastError: Error | null = null;
    for (const modelId of candidates) {
      try {
        await verifyWithFallback(modelId);
        lastError = null;
        break;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        lastError = error;
        if (error instanceof InferenceRetryableError) continue;
        throw error;
      }
    }
    if (lastError) throw lastError;
  }
  return { models };
}

export async function verifyCustomKey(
  apiKey: string,
  fields: Record<string, string>,
): Promise<SnapshotPayload> {
  const key = apiKey.trim();
  if (!key) throw new Error('请填写 API Key');

  const rawUrl = (fields.checkUrl ?? '').trim();
  if (!rawUrl) throw new Error('请填写校验接口地址');
  const url = parseHttpUrl(rawUrl, '校验接口地址');

  const method = (fields.checkMethod ?? '').trim().toUpperCase() || 'GET';
  if (method !== 'GET' && method !== 'POST') {
    throw new Error('请求方式仅支持 GET 或 POST');
  }

  const bodyText = (fields.checkBody ?? '').trim();
  let body: string | undefined;
  if (method === 'POST' && bodyText) {
    try {
      JSON.parse(bodyText);
    } catch {
      throw new Error('请求体不是有效的 JSON');
    }
    body = bodyText;
  }

  const headers: Record<string, string> = {
    Authorization: `Bearer ${key}`,
    Accept: 'application/json',
  };
  if (body) headers['Content-Type'] = 'application/json';

  let res: Response;
  try {
    res = await fetchWithProxy(url.toString(), {
      method,
      headers,
      body,
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error('连接校验接口超时，请检查地址和网络后重试');
    }
    throw new Error('无法连接校验接口，请检查地址和网络后重试');
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error('API Key 无效或已失效（401）');
  }
  if (res.status === 429) {
    throw new Error('请求过于频繁，已触发限流（429），稍后自动重试');
  }
  if (!res.ok) {
    throw new Error(`校验接口返回异常（${res.status}）`);
  }
  try {
    await res.body?.cancel();
  } catch {
    // ignore body cancel errors
  }
  return {};
}

export async function fetchCustomBalance(
  apiKey: string,
  fields: Record<string, string>,
): Promise<SnapshotPayload> {
  const key = apiKey.trim();
  if (!key) throw new Error('请填写 API Key');

  const endpoint = (fields.endpoint ?? '').trim();
  if (!endpoint) throw new Error('请填写接口地址');

  const url = parseHttpUrl(endpoint, '接口地址');

  const totalPath = (fields.totalPath ?? '').trim();
  if (!totalPath) throw new Error('请填写总余额字段路径');
  const toppedUpPath = (fields.toppedUpPath ?? '').trim();
  const grantedPath = (fields.grantedPath ?? '').trim();
  const currency = (fields.currency ?? '').trim().toUpperCase() || 'CNY';

  let res: Response;
  try {
    res = await fetchWithProxy(url.toString(), {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error('连接自定义接口超时，请检查地址和网络后重试');
    }
    throw new Error('无法连接自定义接口，请检查地址和网络后重试');
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error('API Key 无效或已失效（401）');
  }
  if (res.status === 429) {
    throw new Error('请求过于频繁，已触发限流（429），稍后自动重试');
  }
  if (!res.ok) {
    throw new Error(`自定义接口返回异常（${res.status}）`);
  }

  let data: unknown;
  try {
    data = await res.json();
  } catch {
    throw new Error('自定义接口返回的内容不是有效 JSON');
  }

  const total = resolveAmount(data, totalPath, '总余额');
  const granted = grantedPath ? Math.max(0, resolveAmount(data, grantedPath, '赠送余额')) : 0;
  let toppedUp: number;
  if (toppedUpPath) {
    toppedUp = resolveAmount(data, toppedUpPath, '充值余额');
  } else {
    toppedUp = Math.max(0, total - granted);
  }

  return {
    money: {
      currency,
      totalCents: Math.round(total * 100),
      toppedUpCents: Math.round(toppedUp * 100),
      grantedCents: Math.round(granted * 100),
    },
  };
}

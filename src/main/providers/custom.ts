import type { ProviderMeta, SnapshotPayload } from '@shared/types';

export const customMeta: ProviderMeta = {
  id: 'custom',
  displayName: '自定义接口',
  kind: 'money',
  autoRefresh: true,
  apiKeyLabel: 'API Key',
  hint: '只填写名称、备注和 API Key 时仅作为本地保管，不请求接口；如填写「接口地址 + 总余额字段路径」则自动查询余额并计入总览。查询时以 GET 请求接口地址并携带 Authorization: Bearer <API Key>，字段路径支持 data.total_balance、balance_infos[0].total_balance。',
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

export async function fetchCustomBalance(
  apiKey: string,
  fields: Record<string, string>,
): Promise<SnapshotPayload> {
  const key = apiKey.trim();
  if (!key) throw new Error('请填写 API Key');

  const endpoint = (fields.endpoint ?? '').trim();
  if (!endpoint) throw new Error('请填写接口地址');

  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error('接口地址格式无效，请填写 http:// 或 https:// 开头的地址');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('接口地址仅支持 http:// 或 https://');
  }

  const totalPath = (fields.totalPath ?? '').trim();
  if (!totalPath) throw new Error('请填写总余额字段路径');
  const toppedUpPath = (fields.toppedUpPath ?? '').trim();
  const grantedPath = (fields.grantedPath ?? '').trim();
  const currency = (fields.currency ?? '').trim().toUpperCase() || 'CNY';

  let res: Response;
  try {
    res = await fetch(url.toString(), {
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

import type { ProviderMeta, SnapshotPayload } from '@shared/types';
import { fetchWithProxy } from '../net';

export const deepseekMeta: ProviderMeta = {
  id: 'deepseek',
  displayName: 'DeepSeek',
  kind: 'money',
  autoRefresh: true,
  apiKeyLabel: 'API Key / Auth Token',
  hint: '根据认证方式填写 API Key 或 x-dsh-auth-token。通过 /user/balance 读取余额，之后按设置间隔采样。接口地址留空时使用官方 https://api.deepseek.com；Token 是否支持余额接口以服务端响应为准。',
  fields: [
    {
      name: 'authMode',
      label: '认证方式',
      type: 'text',
      defaultValue: 'bearer',
      required: false,
      wide: true,
    },
    {
      name: 'baseUrl',
      label: '接口地址（可选）',
      type: 'text',
      placeholder: '默认 https://api.deepseek.com，可填写代理或中转地址',
      required: false,
      wide: true,
    },
  ],
};

interface DeepSeekBalanceInfo {
  currency?: string;
  total_balance?: string | number;
  granted_balance?: string | number;
  topped_up_balance?: string | number;
}

interface DeepSeekBalanceResponse {
  is_available?: boolean;
  balance_infos?: DeepSeekBalanceInfo[];
}

function toCents(value: unknown): number {
  const n = typeof value === 'number' ? value : Number.parseFloat(String(value ?? '0'));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}

export function buildBalanceUrl(fields: Record<string, string>): string {
  const raw = (fields.baseUrl ?? '').trim();
  if (!raw) return 'https://api.deepseek.com/user/balance';

  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error('接口地址格式无效，请填写 http:// 或 https:// 开头的地址');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('接口地址仅支持 http:// 或 https://');
  }
  const base = raw.replace(/\/+$/, '');
  if (base.endsWith('/user/balance')) return base;
  return `${base}/user/balance`;
}

export async function fetchDeepSeekBalance(
  apiKey: string,
  fields: Record<string, string> = {},
): Promise<SnapshotPayload> {
  const key = apiKey.trim();
  if (!key) throw new Error('请填写 API Key');
  const endpoint = buildBalanceUrl(fields);
  const authMode = fields.authMode || 'bearer';
  if (authMode !== 'bearer' && authMode !== 'dsh-token') {
    throw new Error('不支持的 DeepSeek 认证方式');
  }
  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...(authMode === 'dsh-token'
      ? { 'x-dsh-auth-token': key }
      : { Authorization: `Bearer ${key}` }),
  };

  let res: Response;
  try {
    res = await fetchWithProxy(endpoint, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error('连接 DeepSeek 接口超时，请检查网络后重试');
    }
    throw new Error('无法连接 DeepSeek 接口，请检查网络后重试');
  }

  if (res.status === 401 || res.status === 403) {
    throw new Error('API Key 无效或已失效（401）');
  }
  if (res.status === 429) {
    throw new Error('请求过于频繁，已触发限流（429），稍后自动重试');
  }
  if (!res.ok) {
    throw new Error(`DeepSeek 接口返回异常（${res.status}）`);
  }

  let data: DeepSeekBalanceResponse;
  try {
    data = (await res.json()) as DeepSeekBalanceResponse;
  } catch {
    throw new Error('DeepSeek 接口返回数据无法解析');
  }

  const info = data.balance_infos?.[0];
  if (!info) {
    throw new Error('DeepSeek 接口未返回余额信息');
  }

  return {
    money: {
      currency: typeof info.currency === 'string' && info.currency ? info.currency : 'CNY',
      totalCents: toCents(info.total_balance),
      toppedUpCents: toCents(info.topped_up_balance),
      grantedCents: toCents(info.granted_balance),
    },
  };
}

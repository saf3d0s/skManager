import type { ProviderMeta, SnapshotPayload } from '@shared/types';
import { fetchWithProxy } from '../net';

export const deepseekMeta: ProviderMeta = {
  id: 'deepseek',
  displayName: 'DeepSeek',
  kind: 'money',
  autoRefresh: true,
  apiKeyLabel: 'API Key',
  hint: '保存后自动读取总余额、充值余额、赠送余额，之后按设置间隔采样并估算每日消耗。接口地址留空时使用官方 https://api.deepseek.com。',
  fields: [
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

function buildBalanceUrl(fields: Record<string, string>): string {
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

  let res: Response;
  try {
    res = await fetchWithProxy(endpoint, {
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

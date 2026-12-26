import type { BuiltinProviderId, ProviderMeta, SnapshotPayload } from '@shared/types';
import { parseHttpUrl, verifyModelList } from './custom';
import { fetchWithProxy } from '../net';

type AuthCheck = 'openrouter-key' | 'ppio-user';

interface BuiltinPreset {
  id: BuiltinProviderId;
  displayName: string;
  baseUrl: string;
  authCheck?: AuthCheck;
  hint?: string;
}

export const BUILTIN_PRESETS: BuiltinPreset[] = [
  {
    id: 'volcengine',
    displayName: '火山引擎',
    baseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
  },
  {
    id: 'minimax-cn',
    displayName: 'MiniMax CN',
    baseUrl: 'https://api.minimax.cn/v1',
  },
  {
    id: 'minimax-global',
    displayName: 'MiniMax Global',
    baseUrl: 'https://api.minimax.io/v1',
  },
  {
    id: 'bigmodel',
    displayName: 'Bigmodel',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
  },
  {
    id: 'aliyun',
    displayName: '阿里通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  },
  {
    id: 'aliyun-coding-plan',
    displayName: '阿里云 Coding Plan',
    baseUrl: 'https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1',
  },
  {
    id: 'xiaomi-mimo',
    displayName: 'Xiaomi MiMo',
    baseUrl: 'https://api.xiaomimimo.com/v1',
  },
  {
    id: 'siliconflow',
    displayName: '硅基流动',
    baseUrl: 'https://api.siliconflow.cn/v1',
  },
  {
    id: 'zai',
    displayName: 'Z.ai',
    baseUrl: 'https://api.z.ai/api/paas/v4',
  },
  {
    id: 'openrouter',
    displayName: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    authCheck: 'openrouter-key',
    hint: 'OpenRouter 的 /models 为公开接口，保存或刷新时会先校验 /key 确认 API Key 有效，再保存模型列表。不计入总览，可修改接口地址（如使用代理）。',
  },
  {
    id: 'kimi-cn',
    displayName: 'Kimi CN',
    baseUrl: 'https://api.moonshot.cn/v1',
  },
  {
    id: 'kimi-global',
    displayName: 'Kimi Global',
    baseUrl: 'https://api.moonshot.ai/v1',
  },
  {
    id: 'byteplus',
    displayName: 'BytePlus',
    baseUrl: 'https://ark.ap-southeast.bytepluses.com/api/v3',
  },
  {
    id: 'tencent-cloud',
    displayName: '腾讯云',
    baseUrl: 'https://tokenhub.tencentmaas.com/v1',
  },
  {
    id: 'gitee-ai',
    displayName: '模力方舟',
    baseUrl: 'https://ai.gitee.com/v1',
  },
  {
    id: 'ppio',
    displayName: 'PPIO',
    baseUrl: 'https://api.ppio.com/openai',
    authCheck: 'ppio-user',
    hint: 'PPIO 的 /openai/models 为公开接口，保存或刷新时会先校验账户接口确认 API Key 有效，再保存模型列表。不计入总览，可修改接口地址（如使用代理）。',
  },
  {
    id: 'tokenpony',
    displayName: '小马算力',
    baseUrl: 'https://api.tokenpony.cn/v1',
  },
];

const DEFAULT_HINT =
  '以 GET 请求 {接口地址}/models 并携带 Bearer <API Key>：2xx 且返回合法模型列表（data 或 models）即判定有效，同时保存模型列表；不计入总览。接口地址可修改（如使用代理或不同地域节点）。';

const INFERENCE_HINT_SUFFIX =
  ' 模型列表校验通过后，还会自动尝试列表中的多个模型（任一可用即判定有效），以 POST {接口地址}/chat/completions 发送 max_tokens:1 的最小请求，用于发现账户欠费、余额不足、模型权限不足等问题；可在「推理校验模型」指定模型（留空自动尝试、填写后仅校验该模型）。每次自动刷新都会重复调用并消耗极少量 token。';

export function builtinMetaOf(preset: BuiltinPreset): ProviderMeta {
  return {
    id: preset.id,
    displayName: preset.displayName,
    kind: 'verify',
    autoRefresh: true,
    apiKeyLabel: 'API Key',
    hint: `${preset.hint ?? DEFAULT_HINT}${INFERENCE_HINT_SUFFIX}`,
    fields: [
      {
        name: 'checkBaseUrl',
        label: '接口地址（Base URL）',
        type: 'text',
        placeholder: preset.baseUrl,
        required: true,
        wide: true,
        defaultValue: preset.baseUrl,
      },
      {
        name: 'checkModel',
        label: '推理校验模型（可选）',
        type: 'text',
        placeholder: '留空自动尝试模型列表中的多个模型；填写后仅校验该模型',
        required: false,
        wide: true,
      },
    ],
  };
}

function buildAuthCheckUrl(preset: BuiltinPreset, baseUrl: string): string {
  const base = baseUrl.replace(/\/+$/, '');
  if (preset.authCheck === 'openrouter-key') {
    return `${base}/key`;
  }
  if (preset.authCheck === 'ppio-user') {
    const parsed = parseHttpUrl(base, '接口地址');
    return new URL('/v3/user', parsed).toString();
  }
  return '';
}

async function checkBearerAuth(apiKey: string, authUrl: string, displayName: string): Promise<void> {
  let res: Response;
  try {
    res = await fetchWithProxy(authUrl, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(10000),
    });
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'TimeoutError' || name === 'AbortError') {
      throw new Error(`连接 ${displayName} 校验接口超时，请检查地址和网络后重试`);
    }
    throw new Error(`无法连接 ${displayName} 校验接口，请检查地址和网络后重试`);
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
    throw new Error(`${displayName} 校验接口返回异常（${res.status}）`);
  }
  await res.body?.cancel().catch(() => {});
}

export function builtinBaseUrl(preset: BuiltinPreset, fields: Record<string, string>): string {
  return (fields.checkBaseUrl ?? '').trim() || preset.baseUrl;
}

export async function verifyBuiltinKey(
  preset: BuiltinPreset,
  apiKey: string,
  fields: Record<string, string>,
): Promise<SnapshotPayload> {
  const key = apiKey.trim();
  if (!key) throw new Error('请填写 API Key');
  const baseUrl = builtinBaseUrl(preset, fields);
  if (preset.authCheck) {
    const authUrl = buildAuthCheckUrl(preset, baseUrl);
    await checkBearerAuth(key, authUrl, preset.displayName);
  }
  return verifyModelList(key, { ...fields, checkBaseUrl: baseUrl });
}

import type { ProviderId, ProviderMeta, SnapshotPayload } from '@shared/types';
import { buildBalanceUrl, deepseekMeta, fetchDeepSeekBalance } from './deepseek';
import { customMeta, fetchCustomBalance, verifyCustomKey, verifyModelList } from './custom';
import { BUILTIN_PRESETS, builtinBaseUrl, builtinMetaOf, verifyBuiltinKey } from './builtin';

export interface ProviderRuntime {
  meta: ProviderMeta;
  refreshAddress(fields: Record<string, string>): string;
  fetchPayload(input: { apiKey: string; fields: Record<string, string> }): Promise<SnapshotPayload>;
}

const providers = {} as Record<ProviderId, ProviderRuntime>;

providers.deepseek = {
  meta: deepseekMeta,
  refreshAddress: buildBalanceUrl,
  fetchPayload: ({ apiKey, fields }) => fetchDeepSeekBalance(apiKey, fields),
};

for (const preset of BUILTIN_PRESETS) {
  providers[preset.id] = {
    meta: builtinMetaOf(preset),
    refreshAddress: (fields) => builtinBaseUrl(preset, fields),
    fetchPayload: ({ apiKey, fields }) => verifyBuiltinKey(preset, apiKey, fields),
  };
}

providers.custom = {
  meta: customMeta,
  refreshAddress: (fields) => {
    const checkMode = (fields.checkMode ?? '').trim();
    const isModels =
      checkMode === 'models' || (!checkMode && Boolean((fields.checkBaseUrl ?? '').trim()));
    if (isModels) return (fields.checkBaseUrl ?? '').trim();
    return (fields.checkUrl ?? '').trim() || (fields.endpoint ?? '').trim();
  },
  fetchPayload: ({ apiKey, fields }) => {
    const checkMode = (fields.checkMode ?? '').trim();
    const isModels =
      checkMode === 'models' || (!checkMode && Boolean((fields.checkBaseUrl ?? '').trim()));
    if (isModels) return verifyModelList(apiKey, fields);
    if ((fields.checkUrl ?? '').trim()) return verifyCustomKey(apiKey, fields);
    return fetchCustomBalance(apiKey, fields);
  },
};

export function listProviderMetas(): ProviderMeta[] {
  return Object.values(providers).map((p) => p.meta);
}

export function getProvider(id: string): ProviderRuntime | null {
  if (Object.prototype.hasOwnProperty.call(providers, id)) {
    return providers[id as ProviderId];
  }
  return null;
}

import type { ProviderId, ProviderMeta, SnapshotPayload } from '@shared/types';
import { deepseekMeta, fetchDeepSeekBalance } from './deepseek';
import { customMeta, fetchCustomBalance, verifyCustomKey, verifyModelList } from './custom';

export interface ProviderRuntime {
  meta: ProviderMeta;
  fetchPayload(input: { apiKey: string; fields: Record<string, string> }): Promise<SnapshotPayload>;
}

const providers: Record<ProviderId, ProviderRuntime> = {
  deepseek: {
    meta: deepseekMeta,
    fetchPayload: ({ apiKey, fields }) => fetchDeepSeekBalance(apiKey, fields),
  },
  custom: {
    meta: customMeta,
    fetchPayload: ({ apiKey, fields }) => {
      const checkMode = (fields.checkMode ?? '').trim();
      const isModels =
        checkMode === 'models' || (!checkMode && Boolean((fields.checkBaseUrl ?? '').trim()));
      if (isModels) return verifyModelList(apiKey, fields);
      if ((fields.checkUrl ?? '').trim()) return verifyCustomKey(apiKey, fields);
      return fetchCustomBalance(apiKey, fields);
    },
  },
};

export function listProviderMetas(): ProviderMeta[] {
  return Object.values(providers).map((p) => p.meta);
}

export function getProvider(id: string): ProviderRuntime | null {
  if (id in providers) return providers[id as ProviderId];
  return null;
}

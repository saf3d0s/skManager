import type { ProviderId, ProviderMeta, SnapshotPayload } from '@shared/types';
import { deepseekMeta, fetchDeepSeekBalance } from './deepseek';
import { bailianMeta, buildBailianPayload } from './bailian';
import { customMeta, fetchCustomBalance } from './custom';

export interface ProviderRuntime {
  meta: ProviderMeta;
  fetchPayload(input: { apiKey: string; fields: Record<string, string> }): Promise<SnapshotPayload>;
}

const providers: Record<ProviderId, ProviderRuntime> = {
  deepseek: {
    meta: deepseekMeta,
    fetchPayload: ({ apiKey, fields }) => fetchDeepSeekBalance(apiKey, fields),
  },
  bailian: {
    meta: bailianMeta,
    fetchPayload: ({ fields }) => Promise.resolve(buildBailianPayload(fields)),
  },
  custom: {
    meta: customMeta,
    fetchPayload: ({ apiKey, fields }) => fetchCustomBalance(apiKey, fields),
  },
};

export function listProviderMetas(): ProviderMeta[] {
  return Object.values(providers).map((p) => p.meta);
}

export function getProvider(id: string): ProviderRuntime | null {
  if (id in providers) return providers[id as ProviderId];
  return null;
}

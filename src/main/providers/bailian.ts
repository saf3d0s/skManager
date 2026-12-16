import type { ProviderMeta, SnapshotPayload } from '@shared/types';

export const bailianMeta: ProviderMeta = {
  id: 'bailian',
  displayName: '阿里百炼',
  kind: 'quota',
  autoRefresh: false,
  apiKeyLabel: 'API Key',
  hint: '席位 Token 暂不参与总览余额统计；额度需手动维护，更新剩余额度时会按差额记录当日消耗。',
  fields: [
    {
      name: 'totalTokens',
      label: 'Token 总额度',
      type: 'text',
      placeholder: '例如 40000000 或 40M',
      required: true,
    },
    {
      name: 'remainingTokens',
      label: '当前剩余',
      type: 'text',
      placeholder: '例如 12800000 或 12.8M',
      required: true,
    },
    {
      name: 'expiresAt',
      label: '到期日',
      type: 'date',
      required: false,
    },
  ],
};

export function parseTokenAmount(raw: string | null | undefined): number | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().replace(/[,，_\s]/g, '');
  if (!s) return null;

  let multiplier = 1;
  const lower = s.toLowerCase();
  if (lower.endsWith('亿')) {
    multiplier = 1e8;
    s = lower.slice(0, -1);
  } else if (lower.endsWith('万') || lower.endsWith('w')) {
    multiplier = 1e4;
    s = lower.slice(0, -1);
  } else if (lower.endsWith('b')) {
    multiplier = 1e9;
    s = lower.slice(0, -1);
  } else if (lower.endsWith('m')) {
    multiplier = 1e6;
    s = lower.slice(0, -1);
  } else if (lower.endsWith('k')) {
    multiplier = 1e3;
    s = lower.slice(0, -1);
  }

  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s) * multiplier;
  if (!Number.isFinite(n)) return null;
  return Math.round(n);
}

export function buildBailianPayload(fields: Record<string, string>): SnapshotPayload {
  const total = parseTokenAmount(fields.totalTokens);
  const remaining = parseTokenAmount(fields.remainingTokens);

  if (total === null) throw new Error('请填写有效的 Token 总额度');
  if (remaining === null) throw new Error('请填写有效的当前剩余额度');
  if (total <= 0) throw new Error('Token 总额度需大于 0');
  if (remaining < 0) throw new Error('当前剩余额度不能小于 0');
  if (remaining > total) throw new Error('当前剩余额度不能大于总额度');

  const expiresAt = (fields.expiresAt ?? '').trim() || null;

  return {
    quota: {
      unit: 'tokens',
      total,
      remaining,
      used: Math.max(0, total - remaining),
      expiresAt,
    },
  };
}

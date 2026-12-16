import type { AssetKind } from '@shared/types';

export function currencySymbol(currency: string): string {
  if (currency === 'CNY') return '¥';
  if (currency === 'USD') return '$';
  return `${currency} `;
}

export function formatMoney(cents: number, currency: string): string {
  const value = (Number.isFinite(cents) ? cents : 0) / 100;
  const text = Math.abs(value).toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${value < 0 ? '-' : ''}${currencySymbol(currency)}${text}`;
}

function compactNumber(value: number): string {
  if (value >= 100) return value.toFixed(0);
  if (value >= 10) return value.toFixed(1).replace(/\.0$/, '');
  return value.toFixed(2).replace(/\.?0+$/, '');
}

export function formatTokens(n: number | null | undefined): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—';
  if (n >= 1e9) return `${compactNumber(n / 1e9)}B`;
  if (n >= 1e6) return `${compactNumber(n / 1e6)}M`;
  if (n >= 1e3) return `${compactNumber(n / 1e3)}K`;
  return String(Math.round(n));
}

export function formatFullNumber(n: number): string {
  return Math.round(n).toLocaleString('zh-CN');
}

export function relativeTime(ts: number | null | undefined, now: number = Date.now()): string {
  if (!ts) return '尚未更新';
  const diff = Math.max(0, now - ts);
  if (diff < 5000) return '刚刚';
  if (diff < 60000) return `${Math.floor(diff / 1000)} 秒前`;
  if (diff < 3600000) return `${Math.floor(diff / 60000)} 分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)} 小时前`;
  return `${Math.floor(diff / 86400000)} 天前`;
}

export function intervalLabel(sec: number): string {
  if (sec % 60 === 0) return `每 ${sec / 60} 分钟`;
  return `每 ${sec} 秒`;
}

export function shortDate(date: string): string {
  const parts = date.split('-');
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function usageText(amount: number, kind: AssetKind, currency: string): string {
  return kind === 'money' ? formatMoney(amount, currency) : `${formatTokens(amount)} tokens`;
}

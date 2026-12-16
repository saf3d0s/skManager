import type { AssetKind, UsagePoint } from '@shared/types';
import { formatFullNumber, formatMoney, formatTokens, shortDate } from '../format';

interface DailyChartProps {
  points: UsagePoint[];
  kind: AssetKind;
  currency: string;
  rangeDays: number;
}

export function DailyChart({ points, kind, currency, rangeDays }: DailyChartProps) {
  const max = points.reduce((acc, p) => Math.max(acc, p.amount), 0);

  if (points.length === 0 || max <= 0) {
    return <div className="chartEmpty">暂无消耗记录，后续采样会自动累计每日估算</div>;
  }

  const lastIndex = points.length - 1;

  return (
    <div
      className="chart"
      style={{ gridTemplateColumns: `repeat(${points.length}, minmax(0, 1fr))` }}
      role="img"
      aria-label="每日消耗柱状图"
    >
      {points.map((point, index) => {
        const isToday = index === lastIndex;
        const pct = point.amount > 0 ? Math.max(6, (point.amount / max) * 100) : 0;
        const showLabel =
          rangeDays <= 7 || index === 0 || index === lastIndex || (lastIndex - index) % 5 === 0;
        const title =
          kind === 'money'
            ? `${point.date} · 估算 ${formatMoney(point.amount, currency)}`
            : `${point.date} · 估算 ${formatTokens(point.amount)} tokens（${formatFullNumber(point.amount)}）`;

        return (
          <div className="barCol" key={point.date}>
            <div className="barArea">
              {point.amount > 0 && (
                <div
                  className={`chartBar ${isToday ? 'today' : ''}`}
                  style={{ height: `${pct}%` }}
                  title={title}
                />
              )}
            </div>
            <span className={`barLabel ${isToday ? 'today' : ''}`}>
              {showLabel ? shortDate(point.date) : '\u00A0'}
            </span>
          </div>
        );
      })}
    </div>
  );
}

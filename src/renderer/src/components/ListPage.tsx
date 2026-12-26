import { useEffect, useMemo, useState } from 'react';
import type { CredentialSummary, OverviewData, RefreshProgress, Settings } from '@shared/types';
import { formatMoney, formatTokens, intervalLabel, relativeTime } from '../format';
import { KeyText } from './KeyText';
import { ChevronRightIcon, PencilIcon, SettingsIcon, TrashIcon } from './Icons';
import logo from '../assets/logo.png';

type Filter = 'all' | PageKind;
type PageKind = 'money' | 'quota' | 'verify' | 'stored' | 'error';

const PAGE_SIZE = 20;
const SEARCH_DEBOUNCE_MS = 250;
const INITIAL_PAGES: Record<PageKind, number> = { money: 1, quota: 1, verify: 1, stored: 1, error: 1 };

function localKeywordMatch(item: CredentialSummary, keyword: string): boolean {
  const haystack = [item.name, item.providerName, item.note, item.keyLast4]
    .join(' ')
    .toLowerCase();
  return haystack.includes(keyword);
}

interface ListPageProps {
  credentials: CredentialSummary[];
  overview: OverviewData | null;
  settings: Settings | null;
  refreshing: boolean;
  refreshProgress: RefreshProgress;
  onRefresh: () => void;
  onAdd: () => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
  onSettings: () => void;
}

function OverviewCards({ overview }: { overview: OverviewData | null }) {
  if (!overview || overview.balances.length === 0) {
    return (
      <div className="overviewCard">
        <div className="ovLeft">
          <span className="ovLabel">总览 · 全部资金余额</span>
          <span className="ovValue">—</span>
          <span className="ovSub">暂无资金账户余额 · 仅保管/校验凭证不计入</span>
        </div>
      </div>
    );
  }

  return (
    <div className="overviewGrid">
      {overview.balances.map((balance) => {
        const total = balance.totalCents;
        const toppedPct =
          total > 0 ? Math.max(0, Math.min(100, (balance.toppedUpCents / total) * 100)) : 0;
        const grantedPct =
          total > 0 ? Math.max(0, Math.min(100, (balance.grantedCents / total) * 100)) : 0;

        return (
          <div className="overviewCard" key={balance.currency}>
            <div className="ovLeft">
              <span className="ovLabel">总览 · 全部资金余额</span>
              <span className="ovValue">{formatMoney(total, balance.currency)}</span>
              <span className="ovSub">
                {balance.accountCount} 个资金账户
                {overview.excludedAccounts > 0
                  ? ` · ${overview.excludedAccounts} 个账户未计入`
                  : ''}
              </span>
            </div>
            <div className="ovRight">
              <div className="splitBar" role="img" aria-label="余额构成">
                <span className="segFill seg1" style={{ width: `${toppedPct}%` }} />
                <span className="segFill seg2" style={{ width: `${grantedPct}%` }} />
              </div>
              <div className="legendRow">
                <span className="legendItem">
                  <i className="swatch sw1" />
                  充值 {formatMoney(balance.toppedUpCents, balance.currency)}
                </span>
                <span className="legendItem">
                  <i className="swatch sw2" />
                  赠送 {formatMoney(balance.grantedCents, balance.currency)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function balanceTexts(item: CredentialSummary): { main: string; sub: string } {
  if (item.kind === 'verify') {
    const count = item.models?.length ?? 0;
    return {
      main: '—',
      sub: count > 0 ? `仅校验有效性 · ${count} 个模型` : '仅校验有效性',
    };
  }
  if (item.kind === 'stored') {
    return { main: '—', sub: '仅保管 · 不查询余额' };
  }
  if (item.kind === 'money') {
    if (!item.money) {
      return {
        main: '—',
        sub: item.status === 'error' ? '暂未获取到余额' : '等待首次更新',
      };
    }
    const { totalCents, grantedCents, toppedUpCents, currency } = item.money;
    return {
      main: formatMoney(totalCents, currency),
      sub:
        grantedCents > 0
          ? `含赠送 ${formatMoney(grantedCents, currency)}`
          : `充值 ${formatMoney(toppedUpCents, currency)}`,
    };
  }

  const quota = item.quota;
  if (!quota) return { main: '—', sub: '等待录入额度' };
  return {
    main: formatTokens(quota.remaining),
    sub: quota.total !== null ? `共 ${formatTokens(quota.total)} tokens` : 'tokens',
  };
}

function CredentialRow({
  item,
  onOpen,
  onEdit,
  onDelete,
}: {
  item: CredentialSummary;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  const balance = balanceTexts(item);
  const isCustom = item.providerId === 'custom';
  const customName = item.name.trim();
  const title = isCustom ? customName || item.providerName : item.providerName;
  const sub = isCustom ? (customName ? item.providerName : '') : item.name;
  const invalidKey =
    item.status === 'error' && /401|403|无效|失效/.test(item.lastError ?? '');
  const statusBadge =
    item.status === 'ok'
      ? { text: '正常', tone: 'ok', title: '最近一次刷新成功' }
      : invalidKey
        ? { text: '401', tone: 'error', title: item.lastError ?? 'API Key 无效或已失效' }
        : null;

  return (
    <div
      className="row"
      role="button"
      tabIndex={0}
      onClick={() => onOpen(item.id)}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onOpen(item.id);
        }
      }}
    >
      <div className="modelCol">
        <span className="modelName">
          {title}
          {item.status === 'error' && (
            <span className="errorTag" title={item.lastError ?? '刷新失败'}>
              刷新失败
            </span>
          )}
        </span>
        {sub && (
          <span className="modelSub" title={sub}>
            {sub}
          </span>
        )}
      </div>
      <div className="skCol">
        {statusBadge && (
          <span className={`keyStatusTag ${statusBadge.tone}`} title={statusBadge.title}>
            {statusBadge.text}
          </span>
        )}
        <KeyText credentialId={item.id} keyLast4={item.keyLast4} showCopy />
      </div>
      <div className="balCol">
        <span className="balValue">{balance.main}</span>
        <span className="balSub">{balance.sub}</span>
      </div>
      <div className="noteCol" title={item.note}>
        {item.note || '—'}
      </div>
      <div className="rowActions">
        <button
          type="button"
          className="iconBtn"
          title="编辑"
          aria-label={`编辑 ${item.name || title}`}
          onClick={(event) => {
            event.stopPropagation();
            onEdit(item.id);
          }}
        >
          <PencilIcon />
        </button>
        <button
          type="button"
          className="iconBtn danger"
          title="删除"
          aria-label={`删除 ${item.name || title}`}
          onClick={(event) => {
            event.stopPropagation();
            onDelete(item.id);
          }}
        >
          <TrashIcon />
        </button>
        <span className="chevIcon">
          <ChevronRightIcon />
        </span>
      </div>
    </div>
  );
}

function GroupSection({
  label,
  first,
  items,
  page,
  onPage,
  onOpen,
  onEdit,
  onDelete,
}: {
  label: string;
  first?: boolean;
  items: CredentialSummary[];
  page: number;
  onPage: (page: number) => void;
  onOpen: (id: string) => void;
  onEdit: (id: string) => void;
  onDelete: (id: string) => void;
}) {
  if (items.length === 0) return null;
  const pageCount = Math.max(1, Math.ceil(items.length / PAGE_SIZE));
  const current = Math.min(Math.max(page, 1), pageCount);
  const start = (current - 1) * PAGE_SIZE;

  return (
    <>
      <div className={`groupLabel${first ? ' first' : ''}`}>{label}</div>
      {items.slice(start, start + PAGE_SIZE).map((item) => (
        <CredentialRow
          key={item.id}
          item={item}
          onOpen={onOpen}
          onEdit={onEdit}
          onDelete={onDelete}
        />
      ))}
      {pageCount > 1 && (
        <div className="pager">
          <span className="caption">
            共 {items.length} 个 · 第 {current}/{pageCount} 页
          </span>
          <div className="pagerActions">
            <button
              type="button"
              className="btn pagerBtn"
              disabled={current <= 1}
              onClick={() => onPage(current - 1)}
            >
              上一页
            </button>
            <button
              type="button"
              className="btn pagerBtn"
              disabled={current >= pageCount}
              onClick={() => onPage(current + 1)}
            >
              下一页
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export function ListPage({
  credentials,
  overview,
  settings,
  refreshing,
  refreshProgress,
  onRefresh,
  onAdd,
  onOpen,
  onEdit,
  onDelete,
  onSettings,
}: ListPageProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [keyMatchIds, setKeyMatchIds] = useState<Set<string> | null>(null);
  const [searchingKey, setSearchingKey] = useState(false);
  const [pages, setPages] = useState<Record<PageKind, number>>(INITIAL_PAGES);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setPages(INITIAL_PAGES);
  }, [query, filter]);

  useEffect(() => {
    const keyword = query.trim();
    if (keyword.length < 4) {
      setKeyMatchIds(null);
      setSearchingKey(false);
      return;
    }
    let active = true;
    setSearchingKey(true);
    const timer = window.setTimeout(() => {
      window.sk.credentials
        .searchByKey(keyword)
        .then((ids) => {
          if (active) setKeyMatchIds(new Set(ids));
        })
        .catch(() => {
          if (active) setKeyMatchIds(null);
        })
        .finally(() => {
          if (active) setSearchingKey(false);
        });
    }, SEARCH_DEBOUNCE_MS);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query, credentials]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const { moneyRows, quotaRows, verifyRows, storedRows, errorRows } = useMemo(() => {
    const normal = credentials.filter((c) => c.status !== 'error');
    const money = normal
      .filter((c) => c.kind === 'money')
      .sort((a, b) => (b.money?.totalCents ?? -1) - (a.money?.totalCents ?? -1));
    const quota = normal
      .filter((c) => c.kind === 'quota')
      .sort((a, b) => (b.quota?.remaining ?? -1) - (a.quota?.remaining ?? -1));
    const verify = normal.filter((c) => c.kind === 'verify');
    const stored = normal.filter((c) => c.kind === 'stored');
    const error = credentials.filter((c) => c.status === 'error');
    return { moneyRows: money, quotaRows: quota, verifyRows: verify, storedRows: stored, errorRows: error };
  }, [credentials]);

  const lastCheckedAt = useMemo(() => {
    let max: number | null = null;
    for (const item of credentials) {
      if (item.lastCheckedAt && (max === null || item.lastCheckedAt > max)) {
        max = item.lastCheckedAt;
      }
    }
    return max;
  }, [credentials]);

  const keyword = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    if (!keyword) {
      return { money: moneyRows, quota: quotaRows, verify: verifyRows, stored: storedRows, error: errorRows };
    }
    const match = (item: CredentialSummary) =>
      localKeywordMatch(item, keyword) || (keyMatchIds?.has(item.id) ?? false);
    return {
      money: moneyRows.filter(match),
      quota: quotaRows.filter(match),
      verify: verifyRows.filter(match),
      stored: storedRows.filter(match),
      error: errorRows.filter(match),
    };
  }, [keyword, keyMatchIds, moneyRows, quotaRows, verifyRows, storedRows, errorRows]);

  const pollLabel = settings ? intervalLabel(settings.pollIntervalSec) : '每 1 分钟';
  const visibleMoney = filter === 'all' || filter === 'money' ? filtered.money : [];
  const visibleQuota = filter === 'all' || filter === 'quota' ? filtered.quota : [];
  const visibleVerify = filter === 'all' || filter === 'verify' ? filtered.verify : [];
  const visibleStored = filter === 'all' || filter === 'stored' ? filtered.stored : [];
  const visibleError = filter === 'all' || filter === 'error' ? filtered.error : [];
  const showTable =
    visibleMoney.length > 0 ||
    visibleQuota.length > 0 ||
    visibleVerify.length > 0 ||
    visibleStored.length > 0 ||
    visibleError.length > 0;

  return (
    <div className="page">
      <header className="pageHead">
        <div>
          <div className="titleRow">
            <img className="brandLogo" src={logo} alt="" width={28} height={28} />
            <h1 className="appTitle">我的密钥</h1>
          </div>
          <div className="caption">
            {lastCheckedAt ? `更新于 ${relativeTime(lastCheckedAt, now)} · ` : ''}
            {pollLabel}自动更新
          </div>
        </div>
        <div className="headActions">
          {(refreshProgress.running || refreshProgress.total > 0) && (
            <span className="caption" role="status">
              已完成 {refreshProgress.completed}/{refreshProgress.total} · 失败 {refreshProgress.failed}
            </span>
          )}
          <button className="btn" type="button" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? '刷新中…' : '刷新'}
          </button>
          <button className="btn primary" type="button" onClick={onAdd}>
            ＋ 添加
          </button>
          <button
            className="iconBtn wide"
            type="button"
            onClick={onSettings}
            aria-label="设置"
            title="设置"
          >
            <SettingsIcon />
          </button>
        </div>
      </header>

      <OverviewCards overview={overview} />

      <div className="listCard">
        {credentials.length === 0 ? (
          <div className="emptyState">
            <div className="emptyTitle">还没有保存任何 SK</div>
            <div className="caption">
              添加 DeepSeek 或内置模型接口即可自动校验并保存模型列表；自定义接口支持查询余额、校验有效性或仅保管。
            </div>
            <button className="btn primary" type="button" onClick={onAdd}>
              ＋ 添加凭证
            </button>
          </div>
        ) : (
          <>
            <div className="filters">
              <input
                className="input searchInput"
                type="search"
                value={query}
                placeholder="搜索名称、备注、密钥或后四位"
                aria-label="搜索凭证"
                onChange={(event) => setQuery(event.target.value)}
              />
              <div className="filterGroup">
                <button
                  type="button"
                  className={`filterChip ${filter === 'all' ? 'active' : ''}`}
                  onClick={() => setFilter('all')}
                >
                  全部
                </button>
                <button
                  type="button"
                  className={`filterChip ${filter === 'money' ? 'active' : ''}`}
                  onClick={() => setFilter('money')}
                >
                  金额
                </button>
                {verifyRows.length > 0 && (
                  <button
                    type="button"
                    className={`filterChip ${filter === 'verify' ? 'active' : ''}`}
                    onClick={() => setFilter('verify')}
                  >
                    校验
                  </button>
                )}
                {quotaRows.length > 0 && (
                  <button
                    type="button"
                    className={`filterChip ${filter === 'quota' ? 'active' : ''}`}
                    onClick={() => setFilter('quota')}
                  >
                    Token
                  </button>
                )}
                {storedRows.length > 0 && (
                  <button
                    type="button"
                    className={`filterChip ${filter === 'stored' ? 'active' : ''}`}
                    onClick={() => setFilter('stored')}
                  >
                    仅保管
                  </button>
                )}
                <button
                  type="button"
                  className={`filterChip ${filter === 'error' ? 'active' : ''}`}
                  onClick={() => setFilter('error')}
                >
                  刷新失败
                </button>
              </div>
              <span className="caption">{searchingKey ? '搜索密钥中…' : '按余额从高到低'}</span>
            </div>

            {showTable ? (
              <>
                <div className="tableHead">
                  <span>模型</span>
                  <span>SK</span>
                  <span>余额</span>
                  <span>备注</span>
                  <span />
                </div>
                <GroupSection
                  label="资金账户"
                  first
                  items={visibleMoney}
                  page={pages.money}
                  onPage={(page) => setPages((prev) => ({ ...prev, money: page }))}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
                <GroupSection
                  label="Token 配额"
                  items={visibleQuota}
                  page={pages.quota}
                  onPage={(page) => setPages((prev) => ({ ...prev, quota: page }))}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
                <GroupSection
                  label="有效性校验"
                  items={visibleVerify}
                  page={pages.verify}
                  onPage={(page) => setPages((prev) => ({ ...prev, verify: page }))}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
                <GroupSection
                  label="仅保管"
                  items={visibleStored}
                  page={pages.stored}
                  onPage={(page) => setPages((prev) => ({ ...prev, stored: page }))}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
                <GroupSection
                  label="刷新失败"
                  first={!visibleMoney.length && !visibleQuota.length && !visibleVerify.length && !visibleStored.length}
                  items={visibleError}
                  page={pages.error}
                  onPage={(page) => setPages((prev) => ({ ...prev, error: page }))}
                  onOpen={onOpen}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              </>
            ) : (
              <div className="emptyRows">{keyword ? '没有匹配的凭证' : '该分类下暂无凭证'}</div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

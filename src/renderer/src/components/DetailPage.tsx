import { useCallback, useEffect, useState } from 'react';
import type {
  CredentialDetail,
  MoneyBalance,
  QuotaInfo,
  Settings,
  UsagePoint,
} from '@shared/types';
import { formatMoney, formatTokens, intervalLabel, relativeTime, usageText } from '../format';
import { DailyChart } from './DailyChart';
import { KeyText } from './KeyText';
import { DeleteCredentialModal } from './DeleteCredentialModal';

interface DetailPageProps {
  credentialId: string;
  dataVersion: number;
  settings: Settings | null;
  onBack: () => void;
  onEdit: () => void;
  onDeleted: () => void;
}

function MoneyPanel({ money }: { money?: MoneyBalance }) {
  if (!money) {
    return (
      <div className="panel">
        <div className="panelHead">
          <span className="panelTitle">余额构成</span>
        </div>
        <div className="chartEmpty">暂无余额数据</div>
      </div>
    );
  }

  const total = money.totalCents;
  const toppedPct = total > 0 ? Math.max(0, Math.min(100, (money.toppedUpCents / total) * 100)) : 0;
  const grantedPct = total > 0 ? Math.max(0, Math.min(100, (money.grantedCents / total) * 100)) : 0;

  return (
    <div className="panel">
      <div className="panelHead">
        <span className="panelTitle">余额构成</span>
        <span className="caption">{money.currency}</span>
      </div>
      <div className="totalBlock">
        <span className="caption">总余额</span>
        <span className="bigValue">{formatMoney(total, money.currency)}</span>
      </div>
      <div className="breakRows">
        <div className="breakRow">
          <span className="legendItem">
            <i className="swatch sw1" />
            充值余额
          </span>
          <span className="monoVal">{formatMoney(money.toppedUpCents, money.currency)}</span>
        </div>
        <div className="breakRow">
          <span className="legendItem">
            <i className="swatch sw2" />
            赠送余额
          </span>
          <span className="monoVal">{formatMoney(money.grantedCents, money.currency)}</span>
        </div>
      </div>
      <div className="splitBar" role="img" aria-label="余额构成">
        <span className="segFill seg1" style={{ width: `${toppedPct}%` }} />
        <span className="segFill seg2" style={{ width: `${grantedPct}%` }} />
      </div>
      <div className="hintLine">
        总余额 = 充值余额 + 赠送余额；每日消耗按采样差分估算，赠送分项的变化会保留在采样记录中。
      </div>
    </div>
  );
}

function QuotaPanel({ quota }: { quota?: QuotaInfo }) {
  if (!quota) {
    return (
      <div className="panel">
        <div className="panelHead">
          <span className="panelTitle">配额额度</span>
        </div>
        <div className="chartEmpty">暂无额度数据</div>
      </div>
    );
  }

  const total = quota.total;
  const remaining = quota.remaining;
  const pct =
    total !== null && total > 0 && remaining !== null
      ? Math.max(0, Math.min(100, (remaining / total) * 100))
      : 0;
  const used =
    quota.used ?? (total !== null && remaining !== null ? Math.max(0, total - remaining) : null);
  const expiresAt = quota.expiresAt;
  const expired = expiresAt ? new Date(`${expiresAt}T23:59:59`).getTime() < Date.now() : false;

  return (
    <div className="panel">
      <div className="panelHead">
        <span className="panelTitle">配额额度</span>
        <span className="caption">手动维护</span>
      </div>
      <div className="totalBlock">
        <span className="caption">当前剩余</span>
        <span className="bigValue">
          {formatTokens(remaining)}
          <span className="bigSuffix"> / {formatTokens(total)} tokens</span>
        </span>
      </div>
      <div className="quotaBar" role="img" aria-label={`剩余占比 ${Math.round(pct)}%`}>
        <span className="quotaFill" style={{ width: `${pct}%` }} />
      </div>
      <div className="breakRows">
        <div className="breakRow">
          <span className="caption">剩余占比</span>
          <span className="monoVal">{Math.round(pct)}%</span>
        </div>
        <div className="breakRow">
          <span className="caption">已用</span>
          <span className="monoVal">{formatTokens(used)} tokens</span>
        </div>
        <div className="breakRow">
          <span className="caption">到期日</span>
          <span className={`monoVal ${expired ? 'warningText' : ''}`}>
            {expiresAt ? `${expiresAt}${expired ? '（已到期）' : ''}` : '未设置'}
          </span>
        </div>
      </div>
      <div className="hintLine">
        在「编辑」中更新剩余额度，系统会按差额记录当日消耗；配额型凭证不计入总览余额。
      </div>
    </div>
  );
}

function StoredPanel() {
  return (
    <div className="panel">
      <div className="panelHead">
        <span className="panelTitle">仅保管凭证</span>
        <span className="caption">不请求接口</span>
      </div>
      <div className="hintLine">
        该凭证仅用于本地保管，不会请求接口查询余额，也不计入首页资金总览。点击上方眼睛图标可显示完整 Key 并复制。
      </div>
      <div className="hintLine">
        如需查询余额或校验 Key 有效性，请点击「编辑」，选择对应保存方式并填写配置后保存即可。
      </div>
    </div>
  );
}

function VerifyPanel({
  fields,
  models = [],
}: {
  fields: Record<string, string>;
  models?: string[];
}) {
  const checkMode = (fields.checkMode ?? '').trim();
  const baseUrl = (fields.checkBaseUrl ?? '').trim();
  const isModels = checkMode === 'models' || (!checkMode && Boolean(baseUrl));
  const url = isModels ? baseUrl : (fields.checkUrl ?? '').trim();
  const method = (fields.checkMethod ?? '').trim().toUpperCase() || 'GET';
  const body = (fields.checkBody ?? '').trim();
  const checkModel = (fields.checkModel ?? '').trim();
  const normalizedBase = url.replace(/\/+$/, '');
  const isAnthropic = isModels && (fields.checkProtocol ?? '').trim() === 'anthropic';
  const isResponses = isModels && (fields.checkProtocol ?? '').trim() === 'responses';
  const nativeEndpoint = (endpoint: 'models' | 'messages' | 'responses') => {
    try {
      const parsed = new URL(url);
      let path = parsed.pathname.replace(/\/+$/, '').replace(
        isResponses ? /\/(models|responses|chat\/completions)$/ : /\/(models|messages)$/,
        '',
      );
      if (isResponses) path = path || '/v1';
      else if (!path.endsWith('/v1')) path += '/v1';
      parsed.pathname = `${path}/${endpoint}`;
      return parsed.toString();
    } catch {
      return '';
    }
  };
  const modelsEndpoint = isAnthropic || isResponses ? nativeEndpoint('models') :
    isModels && url
      ? normalizedBase.endsWith('/models')
        ? normalizedBase
        : `${normalizedBase}/models`
      : '';
  const inferenceBase = normalizedBase.endsWith('/models')
    ? normalizedBase.slice(0, -'/models'.length)
    : normalizedBase;
  const inferenceEndpoint = isResponses ? nativeEndpoint('responses') : isAnthropic ? nativeEndpoint('messages') :
    isModels && inferenceBase
      ? inferenceBase.endsWith('/chat/completions')
        ? inferenceBase
        : `${inferenceBase}/chat/completions`
      : '';

  return (
    <div className="panel">
      <div className="panelHead">
        <span className="panelTitle">Key 有效性校验</span>
        <span className="caption">不计入总览</span>
      </div>
      <div className="verifyMeta">
        <span className="fieldLabel">{isModels ? '模型列表接口' : '校验接口'}</span>
        <code className="verifyUrl">
          {isModels ? `GET ${modelsEndpoint || '—'}` : `${method} ${url || '—'}`}
        </code>
      </div>
      {isModels && (
        <>
          <div className="verifyMeta">
            <span className="fieldLabel">推理校验接口</span>
            <code className="verifyUrl">POST {inferenceEndpoint || '—'}</code>
          </div>
          <div className="verifyMeta">
            <span className="fieldLabel">推理校验模型</span>
            {checkModel ? (
              <code className="verifyUrl">{checkModel}</code>
            ) : (
              <span className="caption">留空，自动尝试模型列表中的多个模型</span>
            )}
          </div>
        </>
      )}
      {isModels && (
        <div className="verifyMeta">
          <span className="fieldLabel">
            模型列表{models.length > 0 ? ` · ${models.length} 个` : ''}
          </span>
          {models.length > 0 ? (
            <div className="modelChips">
              {models.map((id) => (
                <span className="modelChip" key={id}>
                  {id}
                </span>
              ))}
            </div>
          ) : (
            <span className="caption">暂无模型列表，校验成功后会保存</span>
          )}
        </div>
      )}
      {!isModels && method === 'POST' && body && (
        <div className="verifyMeta">
          <span className="fieldLabel">请求体</span>
          <code className="verifyUrl">{body}</code>
        </div>
      )}
      <div className="hintLine">
        {isResponses
          ? '使用 OpenAI Responses 协议获取模型列表并发送推理请求（max_output_tokens:16）。自动尝试多个候选模型，指定模型时仅校验该模型。每次刷新可能产生 token 费用；不查询余额，不计入总览。'
          : isModels
          ? '以 GET 请求模型列表接口（2xx 且包含合法模型列表判定有效），同时保存返回的模型列表；随后自动尝试模型列表中的多个模型（任一可用即判定有效）以 POST 发送 max_tokens:1 的最小请求，指定推理校验模型时仅校验该模型，每次刷新会消耗极少量 token，用于发现欠费、余额不足或模型权限不足。不查询余额，也不计入首页资金总览。'
          : '通过校验接口返回的 HTTP 状态判断 Key 是否有效（2xx 有效，401/403 失效）；每次自动刷新会重新校验，不查询余额，也不计入首页资金总览。'}
      </div>
    </div>
  );
}

export function DetailPage({
  credentialId,
  dataVersion,
  settings,
  onBack,
  onEdit,
  onDeleted,
}: DetailPageProps) {
  const [detail, setDetail] = useState<CredentialDetail | null>(null);
  const [usage, setUsage] = useState<UsagePoint[]>([]);
  const [range, setRange] = useState<7 | 30>(7);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 10000);
    return () => window.clearInterval(timer);
  }, []);

  const reload = useCallback(async () => {
    try {
      const [nextDetail, nextUsage] = await Promise.all([
        window.sk.credentials.get(credentialId),
        window.sk.usage.daily(credentialId, range),
      ]);
      setDetail(nextDetail);
      setUsage(nextUsage);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载失败');
    }
  }, [credentialId, range]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const [nextDetail, nextUsage] = await Promise.all([
          window.sk.credentials.get(credentialId),
          window.sk.usage.daily(credentialId, range),
        ]);
        if (cancelled) return;
        setDetail(nextDetail);
        setUsage(nextUsage);
        setError(null);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载失败');
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [credentialId, range, dataVersion]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await window.sk.refresh.one(credentialId);
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '刷新失败');
    } finally {
      setRefreshing(false);
    }
  };

  if (loading && !detail) {
    return (
      <div className="page">
        <button type="button" className="backBtn" onClick={onBack}>
          ← 返回列表
        </button>
        <div className="modalLoading">加载中…</div>
      </div>
    );
  }

  if (!detail) {
    return (
      <div className="page">
        <button type="button" className="backBtn" onClick={onBack}>
          ← 返回列表
        </button>
        <div className="notice error">{error ?? '凭证不存在或已被删除'}</div>
      </div>
    );
  }

  const currency = detail.money?.currency ?? 'CNY';
  const lastPoint = usage.length > 0 ? usage[usage.length - 1] : null;
  const todayText = lastPoint ? usageText(lastPoint.amount, detail.kind, currency) : '—';
  const pollLabel = settings ? intervalLabel(settings.pollIntervalSec) : '每 1 分钟';
  const invalidKey =
    detail.status === 'error' && /401|403|无效|失效/.test(detail.lastError ?? '');
  const isCustom = detail.providerId === 'custom';
  const customName = detail.name.trim();
  const displayTitle = isCustom ? customName || detail.providerName : detail.providerName;
  const captionPrefix = isCustom
    ? [customName ? detail.providerName : '', detail.note].filter(Boolean).join(' · ')
    : [detail.name, detail.note].filter(Boolean).join(' · ');
  const captionSuffix =
    detail.kind === 'stored'
      ? '仅保管，不查询余额'
      : detail.kind === 'verify'
        ? `有效性校验，不计入总览 · 校验于 ${relativeTime(detail.lastCheckedAt, now)}`
        : `更新于 ${relativeTime(detail.lastCheckedAt, now)}`;
  const caption = [captionPrefix, captionSuffix].filter(Boolean).join(' · ');

  return (
    <div className="page">
      <button type="button" className="backBtn" onClick={onBack}>
        ← 返回列表
      </button>

      <header className="pageHead">
        <div>
          <div className="detailTitleRow">
            <h1 className="appTitle">{displayTitle}</h1>
            <span className="pill">
              {detail.kind === 'money'
                ? '余额型'
                : detail.kind === 'quota'
                  ? '配额型'
                  : detail.kind === 'verify'
                    ? '有效性校验'
                    : '仅保管'}
            </span>
            {detail.status === 'ok' && <span className="statusTag ok">正常</span>}
            {detail.status === 'error' && (
              <span className="statusTag error">{invalidKey ? '401' : '刷新失败'}</span>
            )}
          </div>
          <div className="caption">{caption}</div>
        </div>
        <div className="headActions">
          {(detail.kind === 'money' || detail.kind === 'verify') && (
            <button className="btn" type="button" onClick={() => void handleRefresh()} disabled={refreshing}>
              {refreshing ? '刷新中…' : '刷新'}
            </button>
          )}
          <button className="btn" type="button" onClick={onEdit}>
            编辑
          </button>
          <button className="btn danger" type="button" onClick={() => setConfirmDelete(true)}>
            删除
          </button>
        </div>
      </header>

      {detail.status === 'error' && detail.lastError && (
        <div className="notice error">
          {detail.kind === 'verify'
            ? `校验失败：${detail.lastError}。`
            : `刷新失败：${detail.lastError}。当前展示的是最近一次成功采样的数据。`}
        </div>
      )}

      <div className="keyPanel">
        <span className="fieldLabel">API Key</span>
        <KeyText credentialId={detail.id} variant="box" showCopy keyLast4={detail.keyLast4} />
      </div>

      {detail.kind === 'stored' ? (
        <StoredPanel />
      ) : detail.kind === 'verify' ? (
        <VerifyPanel fields={detail.fields} models={detail.models} />
      ) : (
        <div className="detailGrid">
          {detail.kind === 'money' ? <MoneyPanel money={detail.money} /> : <QuotaPanel quota={detail.quota} />}

          <div className="panel">
            <div className="panelHead">
              <div className="panelTitleWrap">
                <span className="panelTitle">每日消耗</span>
                <span className="caption">今日 {todayText}</span>
              </div>
              <div className="seg">
                <button
                  type="button"
                  className={`segItem ${range === 7 ? 'active' : ''}`}
                  onClick={() => setRange(7)}
                >
                  7 天
                </button>
                <button
                  type="button"
                  className={`segItem ${range === 30 ? 'active' : ''}`}
                  onClick={() => setRange(30)}
                >
                  30 天
                </button>
              </div>
            </div>
            <DailyChart points={usage} kind={detail.kind} currency={currency} rangeDays={range} />
            <div className="panelFoot">
              根据采样差分估算 · {pollLabel}自动采样 · 单位：
              {detail.kind === 'money' ? currency : 'tokens'}
            </div>
          </div>
        </div>
      )}

      {confirmDelete && (
        <DeleteCredentialModal
          credentialId={detail.id}
          credentialName={displayTitle}
          onClose={() => setConfirmDelete(false)}
          onDeleted={() => {
            setConfirmDelete(false);
            onDeleted();
          }}
        />
      )}
    </div>
  );
}

import { useEffect, useState, type FormEvent } from 'react';
import type { ProviderId, ProviderMeta, UpdateCredentialInput } from '@shared/types';
import { Modal } from './Modal';
import { ChevronRightIcon, EyeIcon, EyeOffIcon } from './Icons';

interface CredentialModalProps {
  providers: ProviderMeta[];
  mode: 'add' | 'edit';
  credentialId?: string;
  onClose: () => void;
  onSaved: (id?: string) => void;
}

type CustomMode = 'stored' | 'validate' | 'balance';
type CheckMode = 'models' | 'request';

const CHECK_MODE_FIELDS: Record<CheckMode, string[]> = {
  models: ['checkProtocol', 'checkBaseUrl', 'checkModel'],
  request: ['checkUrl', 'checkMethod', 'checkBody'],
};

const CHECK_ALL_FIELDS = ['checkMode', 'checkProtocol', 'checkBaseUrl', 'checkModel', 'checkUrl', 'checkMethod', 'checkBody'];

const CHECK_MODE_TABS: Array<{ id: CheckMode; label: string }> = [
  { id: 'models', label: '模型列表' },
  { id: 'request', label: '自定义请求' },
];

const CHECK_MODE_HINTS: Record<CheckMode, string> = {
  models:
    '以 GET 请求 {接口地址}/models 并携带 Bearer <API Key>：2xx 且返回合法模型列表（data 或 models）即判定有效，同时保存模型列表；不计入总览。校验通过后还会自动尝试列表中的多个模型（任一可用即判定有效），以 POST {接口地址}/chat/completions 发送 max_tokens:1 的最小请求，用于发现欠费、余额不足或模型权限不足；可在「推理校验模型」指定模型（留空自动尝试、填写后仅校验该模型）。每次自动刷新都会重复调用并消耗极少量 token。',
  request:
    '携带 Bearer <API Key> 请求校验接口：2xx 判定有效，401/403 判定失效；适合没有模型列表接口的订阅类 Key。每次自动刷新会重新校验，不计入总览。',
};

const RESPONSES_MODELS_HINT =
  '使用 OpenAI Responses 协议：携带 Bearer <API Key>，GET /models 获取模型列表，再 POST /responses 发送 input:ping、max_output_tokens:16、stream:false 的推理请求。根地址自动补 /v1，也支持完整 /models、/responses 或 /chat/completions 端点。留空推理校验模型会自动尝试多个候选，指定后仅校验该模型。每次刷新会重复请求，输出预算为 16 token（可能计费）；不查询余额，不计入总览。';

const ANTHROPIC_MODELS_HINT =
  '使用 Anthropic 原生协议：携带 x-api-key: <API Key> 和 anthropic-version: 2023-06-01（不携带 Bearer），GET /v1/models 获取模型列表，再 POST /v1/messages 发送 max_tokens:1、stream:false 的最小推理请求，响应须为 assistant message 且包含 content 数组。接口根地址会自动补 /v1，已有 /v1 不重复，也支持填写完整 /models 或 /messages 端点。留空推理校验模型会自动尝试多个候选，指定后仅校验该模型。每次刷新都会消耗极少量 token；不查询余额，不计入总览。';

const CUSTOM_MODE_FIELDS: Record<CustomMode, string[]> = {
  stored: [],
  validate: [...CHECK_ALL_FIELDS],
  balance: ['endpoint', 'totalPath', 'toppedUpPath', 'grantedPath', 'currency'],
};

const CUSTOM_ALL_FIELDS = [...CUSTOM_MODE_FIELDS.validate, ...CUSTOM_MODE_FIELDS.balance];

const CUSTOM_MODE_TABS: Array<{ id: CustomMode; label: string }> = [
  { id: 'stored', label: '仅保管' },
  { id: 'validate', label: '校验有效性' },
  { id: 'balance', label: '查询余额' },
];

const CUSTOM_MODE_HINTS: Record<CustomMode, string> = {
  stored: '只把 API Key 加密保存到本地，不发送任何网络请求，也不计入首页资金总览。',
  validate:
    '携带 Bearer <API Key> 请求校验接口：2xx 判定有效，401/403 判定失效；适合订阅类 Key（如 GET /v1/models 或 POST /v1/chat/completions）。每次自动刷新会重新校验，不计入总览。',
  balance:
    '以 GET 请求接口地址并按字段路径解析余额，计入首页总览；字段路径支持 data.total_balance、balance_infos[0].total_balance 这类写法。',
};

const PROVIDER_BADGES: Record<string, { label: string; bg: string; fg: string }> = {
  deepseek: { label: 'DS', bg: '#E8F0FF', fg: '#2F6BFF' },
  volcengine: { label: '火', bg: '#E8F3FF', fg: '#1E6FFF' },
  'minimax-cn': { label: 'M', bg: '#FFF0EE', fg: '#FF5A4E' },
  'minimax-global': { label: 'M', bg: '#FFF0EE', fg: '#FF5A4E' },
  bigmodel: { label: 'Z', bg: '#EFEFF2', fg: '#18181B' },
  aliyun: { label: '阿', bg: '#FFF1E6', fg: '#FF6A00' },
  'aliyun-coding-plan': { label: 'C', bg: '#FFF1E6', fg: '#FF6A00' },
  'xiaomi-mimo': { label: 'M', bg: '#F1F1F1', fg: '#333333' },
  siliconflow: { label: 'S', bg: '#F1EBFF', fg: '#6C3BFF' },
  zai: { label: 'Z', bg: '#EFEFF2', fg: '#18181B' },
  openrouter: { label: 'O', bg: '#EFE9FF', fg: '#6C3BFF' },
  'kimi-cn': { label: 'K', bg: '#EFEFF2', fg: '#18181B' },
  'kimi-global': { label: 'K', bg: '#EFEFF2', fg: '#18181B' },
  byteplus: { label: 'B', bg: '#E8F4FF', fg: '#1668DC' },
  'tencent-cloud': { label: 'T', bg: '#E6F7FF', fg: '#0099FF' },
  'gitee-ai': { label: '模', bg: '#E8F7FF', fg: '#0A84FF' },
  ppio: { label: 'P', bg: '#E9F1FF', fg: '#2E5BFF' },
  tokenpony: { label: '马', bg: '#E8F0FF', fg: '#2F54EB' },
  custom: { label: '自', bg: '#F0F0F3', fg: '#52525B' },
};

function ProviderBadge({ id, name }: { id: string; name: string }) {
  const badge = PROVIDER_BADGES[id] ?? {
    label: Array.from(name)[0] ?? '?',
    bg: 'var(--surface-muted)',
    fg: 'var(--text-muted)',
  };
  return (
    <span className="provBadge" style={{ background: badge.bg, color: badge.fg }} aria-hidden="true">
      {badge.label}
    </span>
  );
}

function inferCustomMode(fields: Record<string, string>): CustomMode {
  const checkMode = (fields.checkMode ?? '').trim();
  if (
    (fields.checkUrl ?? '').trim() ||
    (fields.checkBaseUrl ?? '').trim() ||
    (fields.checkModel ?? '').trim() ||
    checkMode === 'models' ||
    checkMode === 'request'
  ) {
    return 'validate';
  }
  if ((fields.endpoint ?? '').trim()) return 'balance';
  return 'stored';
}

function inferCheckMode(fields: Record<string, string>): CheckMode {
  const mode = (fields.checkMode ?? '').trim();
  if (mode === 'models') return 'models';
  if (mode === 'request') return 'request';
  return (fields.checkBaseUrl ?? '').trim() ? 'models' : 'request';
}

function apiKeyFormatError(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (/^[A-Z][A-Z0-9_]*=[^=]/.test(value)) {
    return 'API Key 格式无效：请直接粘贴 Key，不要包含 NAME=value';
  }
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'")) ||
    (value.startsWith('`') && value.endsWith('`'))
  ) {
    return 'API Key 格式无效：请去掉首尾引号后重试';
  }
  if (!/^[\x21-\x7E]+$/.test(value)) {
    return 'API Key 格式无效：仅支持可打印 ASCII 字符，不能包含空格或换行';
  }
  return null;
}

function validateCustomForSubmit(
  mode: CustomMode,
  checkMode: CheckMode,
  fields: Record<string, string>,
): string | null {
  if (mode === 'stored') return null;
  if (mode === 'validate') {
    if (checkMode === 'models') {
      const baseUrl = (fields.checkBaseUrl ?? '').trim();
      if (!baseUrl) return '请填写接口地址';
      try {
        const url = new URL(baseUrl);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') {
          return '接口地址仅支持 http:// 或 https://';
        }
      } catch {
        return '接口地址格式无效，请填写 http:// 或 https:// 开头的地址';
      }
      return null;
    }
    const checkUrl = (fields.checkUrl ?? '').trim();
    if (!checkUrl) return '请填写校验接口地址';
    try {
      const url = new URL(checkUrl);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        return '校验接口地址仅支持 http:// 或 https://';
      }
    } catch {
      return '校验接口地址格式无效，请填写 http:// 或 https:// 开头的地址';
    }
    const method = (fields.checkMethod ?? '').trim().toUpperCase() || 'GET';
    if (method !== 'GET' && method !== 'POST') return '请求方式仅支持 GET 或 POST';
    const body = (fields.checkBody ?? '').trim();
    if (body) {
      if (method === 'GET') return '请求体仅在 POST 请求方式下生效，请清空请求体或改用 POST';
      try {
        JSON.parse(body);
      } catch {
        return '请求体不是有效的 JSON';
      }
    }
    return null;
  }
  if (!(fields.endpoint ?? '').trim()) return '请填写接口地址';
  if (!(fields.totalPath ?? '').trim()) return '请填写总余额字段路径';
  return null;
}

export function CredentialModal({
  providers,
  mode,
  credentialId,
  onClose,
  onSaved,
}: CredentialModalProps) {
  const [providerId, setProviderId] = useState<ProviderId>('deepseek');
  const [providerPicked, setProviderPicked] = useState(mode === 'edit');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
  const [customMode, setCustomMode] = useState<CustomMode>('stored');
  const [checkMode, setCheckMode] = useState<CheckMode>('models');
  const [showKey, setShowKey] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(mode === 'edit');
  const [error, setError] = useState<string | null>(null);

  const meta = providers.find((p) => p.id === providerId) ?? null;

  useEffect(() => {
    if (mode === 'add' && providers.length > 0 && !providers.some((p) => p.id === providerId)) {
      setProviderId(providers[0].id);
    }
  }, [mode, providers, providerId]);

  useEffect(() => {
    if (mode !== 'edit' || !credentialId) return;
    let cancelled = false;
    setLoadingDetail(true);
    window.sk.credentials
      .get(credentialId)
      .then((detail) => {
        if (cancelled) return;
        const loadedFields = detail.fields ?? {};
        setProviderId(detail.providerId);
        setName(detail.name);
        setNote(detail.note);
        setFields(loadedFields);
        setCustomMode(inferCustomMode(loadedFields));
        setCheckMode(inferCheckMode(loadedFields));
        setError(null);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : '加载凭证失败');
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, credentialId]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting || !meta) return;
    setError(null);

    const trimmedName = name.trim();
    if (!trimmedName && meta.id !== 'custom') {
      setError('请填写名称');
      return;
    }
    if (mode === 'add' && !apiKey.trim()) {
      setError('请填写 API Key');
      return;
    }
    if (apiKey.trim()) {
      const keyError = apiKeyFormatError(apiKey);
      if (keyError) {
        setError(keyError);
        return;
      }
    }
    for (const field of meta.fields) {
      if (field.required && !String(fields[field.name] ?? '').trim()) {
        setError(`请填写${field.label}`);
        return;
      }
    }
    if (meta.id === 'custom') {
      const customError = validateCustomForSubmit(customMode, checkMode, fields);
      if (customError) {
        setError(customError);
        return;
      }
    }
    const fieldsToSave =
      meta.id === 'custom' && customMode === 'validate' ? { ...fields, checkMode } : fields;

    setSubmitting(true);
    try {
      if (mode === 'add') {
        const result = await window.sk.credentials.add({
          providerId: meta.id,
          name: trimmedName,
          note: note.trim(),
          apiKey: apiKey.trim(),
          fields: fieldsToSave,
        });
        if (!result.ok) {
          setError(result.error ?? '保存失败');
          return;
        }
        onSaved(result.id);
      } else if (credentialId) {
        const input: UpdateCredentialInput = {
          name: trimmedName,
          note: note.trim(),
          fields: fieldsToSave,
        };
        if (apiKey.trim()) input.apiKey = apiKey.trim();
        const result = await window.sk.credentials.update(credentialId, input);
        if (!result.ok) {
          setError(result.error ?? '保存失败');
          return;
        }
        onSaved();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  };

  const pickProvider = (provider: ProviderMeta) => {
    setProviderId(provider.id);
    const nextFields: Record<string, string> = {};
    for (const field of provider.fields) {
      if (field.defaultValue) nextFields[field.name] = field.defaultValue;
    }
    setFields(nextFields);
    setCustomMode('stored');
    setCheckMode('models');
    setError(null);
    setProviderPicked(true);
  };

  const handleCustomModeChange = (next: CustomMode) => {
    setCustomMode(next);
    if (next === 'validate') setCheckMode('models');
    setFields((prev) => {
      const nextFields = { ...prev };
      for (const name of CUSTOM_ALL_FIELDS) {
        if (!CUSTOM_MODE_FIELDS[next].includes(name)) nextFields[name] = '';
      }
      if (next === 'validate') nextFields.checkMode = 'models';
      return nextFields;
    });
    setError(null);
  };

  const handleCheckModeChange = (next: CheckMode) => {
    setCheckMode(next);
    setFields((prev) => {
      const nextFields = { ...prev };
      for (const name of CHECK_ALL_FIELDS) nextFields[name] = '';
      nextFields.checkMode = next;
      if (next === 'request') nextFields.checkMethod = 'GET';
      return nextFields;
    });
    setError(null);
  };

  const visibleFields =
    meta && providerId === 'custom'
      ? meta.fields.filter((field) =>
          customMode === 'validate'
            ? CHECK_MODE_FIELDS[checkMode].includes(field.name)
            : CUSTOM_MODE_FIELDS[customMode].includes(field.name),
        )
      : (meta?.fields ?? []);
  const hint = meta
    ? providerId === 'custom'
      ? customMode === 'validate'
        ? checkMode === 'models' && (fields.checkProtocol ?? '').trim() === 'anthropic'
          ? ANTHROPIC_MODELS_HINT
          : checkMode === 'models' && (fields.checkProtocol ?? '').trim() === 'responses'
            ? RESPONSES_MODELS_HINT
            : CHECK_MODE_HINTS[checkMode]
        : CUSTOM_MODE_HINTS[customMode]
      : meta.hint
    : '';

  return (
    <Modal
      title={mode === 'add' ? '添加凭证' : '编辑凭证'}
      onClose={() => {
        if (!submitting) onClose();
      }}
    >
      {loadingDetail ? (
        <div className="modalLoading">加载中…</div>
      ) : !providerPicked && mode === 'add' ? (
        <div className="provPicker">
          <div className="provPickerHead">
            <span className="fieldLabel">选择供应商</span>
            <span className="caption">选择内置模型接口并填写 API Key，即可校验有效性并保存模型列表</span>
          </div>
          <div className="provGrid" role="list" aria-label="选择供应商">
            {providers.map((provider) => (
              <button
                key={provider.id}
                type="button"
                className="provCard"
                disabled={submitting}
                onClick={() => pickProvider(provider)}
              >
                <ProviderBadge id={provider.id} name={provider.displayName} />
                <span className="provCardName">{provider.displayName}</span>
                <span className="provCardChev">
                  <ChevronRightIcon size={15} />
                </span>
              </button>
            ))}
          </div>
        </div>
      ) : !meta ? (
        <div className="modalLoading">供应商配置加载中…</div>
      ) : (
        <form className="form" onSubmit={(event) => void handleSubmit(event)}>
          {mode === 'add' && (
            <div className="pickedProvider">
              <span className="pickedProviderMain">
                <ProviderBadge id={meta.id} name={meta.displayName} />
                <span className="pickedProviderName">{meta.displayName}</span>
              </span>
              <button
                type="button"
                className="linkBtn"
                disabled={submitting}
                onClick={() => {
                  setProviderPicked(false);
                  setError(null);
                }}
              >
                更换供应商
              </button>
            </div>
          )}

          <div className="field">
            <span className="fieldLabel">
              {meta.id === 'custom' ? '名称（可选）' : '名称'}
            </span>
            <input
              className="input"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={
                meta.id === 'custom'
                  ? '未填写时显示「自定义接口」'
                  : '例如：主账号'
              }
              autoFocus
            />
          </div>

          <div className="field">
            <span className="fieldLabel">备注</span>
            <input
              className="input"
              type="text"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder="例如：个人主力 / 团队共享"
            />
          </div>

          <div className="field">
            <span className="fieldLabel">{meta.apiKeyLabel}</span>
            <div className="inputAffix">
              <input
                className="input mono"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(event) => setApiKey(event.target.value)}
                placeholder={mode === 'edit' ? '留空则不修改' : 'sk-...'}
                autoComplete="off"
                spellCheck={false}
              />
              <button
                type="button"
                className="iconBtn"
                onClick={() => setShowKey((value) => !value)}
                aria-label={showKey ? '隐藏 Key' : '显示 Key'}
                title={showKey ? '隐藏 Key' : '显示 Key'}
              >
                {showKey ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
          </div>

          {providerId === 'custom' && (
            <div className="field">
              <span className="fieldLabel">保存方式</span>
              <div className="provTabs modeTabs" role="tablist" aria-label="自定义保存方式">
                {CUSTOM_MODE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={customMode === tab.id}
                    className={`provTab ${customMode === tab.id ? 'active' : ''}`}
                    disabled={submitting}
                    onClick={() => handleCustomModeChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {providerId === 'custom' && customMode === 'validate' && (
            <div className="field">
              <span className="fieldLabel">校验方式</span>
              <div className="provTabs modeTabs" role="tablist" aria-label="自定义校验方式">
                {CHECK_MODE_TABS.map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={checkMode === tab.id}
                    className={`provTab ${checkMode === tab.id ? 'active' : ''}`}
                    disabled={submitting}
                    onClick={() => handleCheckModeChange(tab.id)}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {visibleFields.length > 0 && (
            <div className="fieldGrid">
              {visibleFields.map((field) => (
                <div className={`field ${field.wide ? 'wide' : ''}`} key={field.name}>
                  <span className="fieldLabel">
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
                  {providerId === 'deepseek' && field.name === 'authMode' ? (
                    <select
                      className="input"
                      value={fields.authMode || 'bearer'}
                      disabled={submitting}
                      onChange={(event) =>
                        setFields((prev) => ({ ...prev, authMode: event.target.value }))
                      }
                    >
                      <option value="bearer">API Key（Authorization: Bearer）</option>
                      <option value="dsh-token">Auth Token（x-dsh-auth-token）</option>
                    </select>
                  ) : providerId === 'custom' && field.name === 'checkProtocol' ? (
                    <select
                      className="input"
                      value={fields.checkProtocol || 'openai'}
                      disabled={submitting}
                      onChange={(event) =>
                        setFields((prev) => ({ ...prev, checkProtocol: event.target.value }))
                      }
                    >
                      <option value="openai">OpenAI 兼容（Chat Completions）</option>
                      <option value="responses">OpenAI Responses</option>
                      <option value="anthropic">Anthropic 原生</option>
                    </select>
                  ) : field.name === 'checkMethod' ? (
                    <select
                      className="input mono"
                      value={fields.checkMethod || 'GET'}
                      disabled={submitting}
                      onChange={(event) =>
                        setFields((prev) => ({ ...prev, checkMethod: event.target.value }))
                      }
                    >
                      <option value="GET">GET</option>
                      <option value="POST">POST</option>
                    </select>
                  ) : (
                    <input
                      className="input mono"
                      type={field.type === 'date' ? 'date' : 'text'}
                      inputMode={field.type === 'number' ? 'decimal' : undefined}
                      value={fields[field.name] ?? ''}
                      onChange={(event) =>
                        setFields((prev) => ({ ...prev, [field.name]: event.target.value }))
                      }
                      placeholder={field.placeholder ?? ''}
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <p className="formHint">{hint}</p>

          {error && <div className="formError">{error}</div>}

          <div className="modalActions">
            <button className="btn" type="button" onClick={onClose} disabled={submitting}>
              取消
            </button>
            <button className="btn primary" type="submit" disabled={submitting}>
              {submitting ? '处理中…' : mode === 'add' ? '测试并保存' : '保存'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}

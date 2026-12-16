import { useEffect, useState, type FormEvent } from 'react';
import type { ProviderId, ProviderMeta, UpdateCredentialInput } from '@shared/types';
import { Modal } from './Modal';
import { EyeIcon, EyeOffIcon } from './Icons';

interface CredentialModalProps {
  providers: ProviderMeta[];
  mode: 'add' | 'edit';
  credentialId?: string;
  onClose: () => void;
  onSaved: (id?: string) => void;
}

export function CredentialModal({
  providers,
  mode,
  credentialId,
  onClose,
  onSaved,
}: CredentialModalProps) {
  const [providerId, setProviderId] = useState<ProviderId>('deepseek');
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [fields, setFields] = useState<Record<string, string>>({});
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
        setProviderId(detail.providerId);
        setName(detail.name);
        setNote(detail.note);
        setFields(detail.fields ?? {});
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
    if (!trimmedName) {
      setError('请填写名称');
      return;
    }
    if (mode === 'add' && !apiKey.trim()) {
      setError('请填写 API Key');
      return;
    }
    for (const field of meta.fields) {
      if (field.required && !String(fields[field.name] ?? '').trim()) {
        setError(`请填写${field.label}`);
        return;
      }
    }

    setSubmitting(true);
    try {
      if (mode === 'add') {
        const result = await window.sk.credentials.add({
          providerId: meta.id,
          name: trimmedName,
          note: note.trim(),
          apiKey: apiKey.trim(),
          fields,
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
          fields,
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

  return (
    <Modal
      title={mode === 'add' ? '添加凭证' : '编辑凭证'}
      onClose={() => {
        if (!submitting) onClose();
      }}
    >
      {loadingDetail ? (
        <div className="modalLoading">加载中…</div>
      ) : !meta ? (
        <div className="modalLoading">供应商配置加载中…</div>
      ) : (
        <form className="form" onSubmit={(event) => void handleSubmit(event)}>
          {mode === 'add' && (
            <div className="provTabs" role="tablist" aria-label="选择供应商">
              {providers.map((provider) => (
                <button
                  key={provider.id}
                  type="button"
                  role="tab"
                  aria-selected={providerId === provider.id}
                  className={`provTab ${providerId === provider.id ? 'active' : ''}`}
                  disabled={submitting}
                  onClick={() => {
                    setProviderId(provider.id);
                    setFields({});
                    setError(null);
                  }}
                >
                  {provider.displayName}
                </button>
              ))}
            </div>
          )}

          <div className="field">
            <span className="fieldLabel">名称</span>
            <input
              className="input"
              type="text"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="例如：主账号"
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

          {meta.fields.length > 0 && (
            <div className="fieldGrid">
              {meta.fields.map((field) => (
                <div className={`field ${field.wide ? 'wide' : ''}`} key={field.name}>
                  <span className="fieldLabel">
                    {field.label}
                    {field.required ? ' *' : ''}
                  </span>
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
                </div>
              ))}
            </div>
          )}

          <p className="formHint">{meta.hint}</p>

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

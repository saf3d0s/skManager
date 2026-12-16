import { useState, type FormEvent } from 'react';
import type { Settings } from '@shared/types';
import { intervalLabel } from '../format';
import { Modal } from './Modal';

interface SettingsModalProps {
  settings: Settings;
  onClose: () => void;
  onSaved: (settings: Settings) => void;
}

type PollUnit = 'seconds' | 'minutes';

const MIN_SECONDS = 5;
const MAX_SECONDS = 86400;

function toSeconds(value: number, unit: PollUnit): number {
  return Math.round(unit === 'minutes' ? value * 60 : value);
}

export function SettingsModal({ settings, onClose, onSaved }: SettingsModalProps) {
  const initialUnit: PollUnit =
    settings.pollIntervalSec >= 60 && settings.pollIntervalSec % 60 === 0 ? 'minutes' : 'seconds';
  const [pollValue, setPollValue] = useState(
    initialUnit === 'minutes'
      ? String(settings.pollIntervalSec / 60)
      : String(settings.pollIntervalSec),
  );
  const [pollUnit, setPollUnit] = useState<PollUnit>(initialUnit);
  const [theme, setTheme] = useState<Settings['theme']>(settings.theme);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedValue = Number(pollValue);
  const previewSeconds =
    pollValue.trim() && Number.isFinite(parsedValue) && parsedValue > 0
      ? toSeconds(parsedValue, pollUnit)
      : null;
  const previewValid =
    previewSeconds !== null && previewSeconds >= MIN_SECONDS && previewSeconds <= MAX_SECONDS;

  const handleUnitChange = (nextUnit: PollUnit) => {
    if (nextUnit === pollUnit) return;
    const value = Number(pollValue);
    if (pollValue.trim() && Number.isFinite(value) && value > 0) {
      if (nextUnit === 'minutes') {
        setPollValue(String(Number((value / 60).toFixed(2))));
      } else {
        setPollValue(String(Math.round(value * 60)));
      }
    }
    setPollUnit(nextUnit);
    setError(null);
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (saving) return;

    const value = Number(pollValue);
    if (!pollValue.trim() || !Number.isFinite(value) || value <= 0) {
      setError('请输入有效的刷新间隔');
      return;
    }
    const pollIntervalSec = toSeconds(value, pollUnit);
    if (pollIntervalSec < MIN_SECONDS) {
      setError(`刷新间隔不能小于 ${MIN_SECONDS} 秒`);
      return;
    }
    if (pollIntervalSec > MAX_SECONDS) {
      setError('刷新间隔不能超过 24 小时');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const next = await window.sk.settings.set({ pollIntervalSec, theme });
      onSaved(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title="设置"
      onClose={() => {
        if (!saving) onClose();
      }}
    >
      <form className="form" onSubmit={(event) => void handleSubmit(event)}>
        <div className="field">
          <span className="fieldLabel">自动刷新间隔</span>
          <div className="intervalRow">
            <input
              className="input"
              type="number"
              inputMode="decimal"
              step="any"
              value={pollValue}
              onChange={(event) => {
                setPollValue(event.target.value);
                setError(null);
              }}
              aria-label="自动刷新间隔数值"
            />
            <select
              className="input"
              value={pollUnit}
              onChange={(event) => handleUnitChange(event.target.value as PollUnit)}
              aria-label="自动刷新间隔单位"
            >
              <option value="seconds">秒</option>
              <option value="minutes">分钟</option>
            </select>
          </div>
          <span className="formHint">
            {previewValid && previewSeconds !== null
              ? `当前设置：${intervalLabel(previewSeconds)}更新。`
              : `请输入 ${MIN_SECONDS} 秒到 24 小时之间的间隔。`}
            支持秒和分钟，默认每 1 分钟，保存后立即生效。
          </span>
        </div>

        <div className="field">
          <span className="fieldLabel">外观</span>
          <select
            className="input"
            value={theme}
            onChange={(event) => setTheme(event.target.value as Settings['theme'])}
          >
            <option value="system">跟随系统</option>
            <option value="light">浅色</option>
            <option value="dark">深色</option>
          </select>
        </div>

        <p className="formHint">
          总览只统计资金账户余额，席位 Token 不计入；Key 默认隐藏，点击眼睛显示完整内容，落盘使用系统安全存储加密。
        </p>

        {error && <div className="formError">{error}</div>}

        <div className="modalActions">
          <button className="btn" type="button" onClick={onClose} disabled={saving}>
            取消
          </button>
          <button className="btn primary" type="submit" disabled={saving}>
            {saving ? '保存中…' : '保存'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

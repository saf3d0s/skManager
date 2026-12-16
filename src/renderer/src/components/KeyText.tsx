import { useEffect, useRef, useState } from 'react';
import { CheckIcon, CopyIcon, EyeIcon, EyeOffIcon } from './Icons';

interface KeyTextProps {
  credentialId: string;
  variant?: 'inline' | 'box';
  showCopy?: boolean;
  keyLast4?: string;
}

export function KeyText({
  credentialId,
  variant = 'inline',
  showCopy = false,
  keyLast4 = '',
}: KeyTextProps) {
  const hiddenText = keyLast4 ? `sk-••••••••${keyLast4}` : 'sk-••••••••••••';
  const [revealed, setRevealed] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setRevealed(false);
    setKey(null);
    setCopied(false);
  }, [credentialId]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const fetchKey = async (): Promise<string | null> => {
    const result = await window.sk.credentials.reveal(credentialId);
    return result.ok && result.key ? result.key : null;
  };

  const toggle = async () => {
    if (busy) return;
    if (revealed) {
      setRevealed(false);
      setKey(null);
      return;
    }
    setBusy(true);
    try {
      const value = await fetchKey();
      if (value) {
        setKey(value);
        setRevealed(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    let value = key;
    if (!value) value = await fetchKey();
    if (!value) return;
    await window.sk.clipboard.write(value);
    setCopied(true);
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className={`keyRow ${variant}`}>
      <span className={`keyText ${revealed ? 'revealed' : ''}`}>
        {revealed && key ? key : hiddenText}
      </span>
      <button
        type="button"
        className="iconBtn"
        onClick={(event) => {
          event.stopPropagation();
          void toggle();
        }}
        disabled={busy}
        aria-label={revealed ? '隐藏 Key' : '显示完整 Key'}
        title={revealed ? '隐藏 Key' : '显示完整 Key'}
      >
        {revealed ? <EyeOffIcon /> : <EyeIcon />}
      </button>
      {showCopy && (
        <button
          type="button"
          className="iconBtn"
          onClick={(event) => {
            event.stopPropagation();
            void copy();
          }}
          aria-label="复制 Key"
          title={copied ? '已复制' : '复制 Key'}
        >
          {copied ? <CheckIcon /> : <CopyIcon />}
        </button>
      )}
    </div>
  );
}

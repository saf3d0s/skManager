import { useState } from 'react';
import { Modal } from './Modal';

interface DeleteCredentialModalProps {
  credentialId: string;
  credentialName: string;
  onClose: () => void;
  onDeleted: () => void;
}

export function DeleteCredentialModal({
  credentialId,
  credentialName,
  onClose,
  onDeleted,
}: DeleteCredentialModalProps) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleDelete = async () => {
    setDeleting(true);
    setError(null);
    try {
      const result = await window.sk.credentials.remove(credentialId);
      if (!result.ok) {
        setError(result.error ?? '删除失败');
        return;
      }
      onDeleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除失败');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      title="删除凭证"
      onClose={() => {
        if (!deleting) onClose();
      }}
    >
      <p className="confirmText">
        确定删除「{credentialName}」吗？本地保存的 Key、余额快照与用量记录会一并清除，无法恢复。
      </p>
      {error && <div className="formError">{error}</div>}
      <div className="modalActions">
        <button className="btn" type="button" onClick={onClose} disabled={deleting}>
          取消
        </button>
        <button
          className="btn dangerSolid"
          type="button"
          onClick={() => void handleDelete()}
          disabled={deleting}
        >
          {deleting ? '删除中…' : '确认删除'}
        </button>
      </div>
    </Modal>
  );
}

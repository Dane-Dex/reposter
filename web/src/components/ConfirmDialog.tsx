import { Modal } from './Modal';

interface ConfirmDialogProps {
  title: string;
  message: string;
  onConfirm: () => void;
  onCancel: () => void;
  confirmLabel?: string;
  pendingLabel?: string;
  pending?: boolean;
}

export function ConfirmDialog({
  title,
  message,
  onConfirm,
  onCancel,
  confirmLabel = 'Удалить',
  pendingLabel = 'Удаляем…',
  pending = false,
}: ConfirmDialogProps) {
  return (
    <Modal
      title={title}
      onClose={() => {
        if (!pending) {
          onCancel();
        }
      }}
    >
      <p className="confirm__message">{message}</p>
      <div className="confirm__actions">
        <button type="button" className="btn" onClick={onCancel} disabled={pending}>
          Отмена
        </button>
        <button type="button" className="btn btn--danger-solid" onClick={onConfirm} disabled={pending}>
          {pending ? pendingLabel : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

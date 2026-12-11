import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

type ToastAction = { label: string; run: () => void };
type ToastItem = { id: number; message: string; kind: string; action?: ToastAction };
type ConfirmOptions = {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  requireText?: string;
};
type ConfirmState = ConfirmOptions & { id: number };

type UiApi = {
  toast: (message: string, kind?: string, action?: ToastAction) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  copyText: (text: string, label: string) => Promise<void>;
};

const UiContext = createContext<UiApi | null>(null);

export function useUi() {
  const value = useContext(UiContext);
  if (!value) throw new Error('UI is unavailable');
  return value;
}

async function writeToClipboard(text: string) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      /* Fall through to the legacy path. */
    }
  }
  const field = document.createElement('textarea');
  field.value = text;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.appendChild(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand('copy');
  } catch {
    copied = false;
  }
  field.remove();
  return copied;
}

export function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15V6a2 2 0 0 1 2-2h9" />
    </svg>
  );
}

export function ClearIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function CopyButton({ text, label, className }: { text: string; label: string; className?: string }) {
  const { copyText } = useUi();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={`btn ${className || 'btn-secondary btn-xs'}`}
      aria-label={`Copy ${label}`}
      disabled={busy}
      onClick={() => {
        setBusy(true);
        void copyText(text, label).finally(() => setBusy(false));
      }}
    >
      <CopyIcon />
      <span>{label}</span>
    </button>
  );
}

export function CopyIconButton({ text, label }: { text: string; label: string }) {
  const { copyText } = useUi();
  return (
    <button type="button" className="icon-btn copy-icon" aria-label={`Copy ${label}`} onClick={() => void copyText(text, label)}>
      <CopyIcon />
    </button>
  );
}

export function Modal({
  open,
  onClose,
  labelledBy,
  children
}: {
  open: boolean;
  onClose: () => void;
  labelledBy: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="confirm-dialog"
      aria-labelledby={labelledBy}
      onClose={() => {
        if (open) onCloseRef.current();
      }}
    >
      {children}
    </dialog>
  );
}

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);
  const [typed, setTyped] = useState('');
  const resolver = useRef<((ok: boolean) => void) | null>(null);
  const nextId = useRef(1);

  function toast(message: string, kind = 'success', action?: ToastAction) {
    const id = nextId.current++;
    setToasts((current) => [...current, { id, message, kind, action }].slice(-3));
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, action ? 6000 : 3000);
  }

  function confirm(options: ConfirmOptions) {
    setTyped('');
    setConfirmState({ ...options, id: nextId.current++ });
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }

  function closeConfirm(ok: boolean) {
    resolver.current?.(ok);
    resolver.current = null;
    setConfirmState(null);
    setTyped('');
  }

  async function copyText(text: string, label: string) {
    const copied = await writeToClipboard(text);
    toast(copied ? `Copied ${label}` : 'Clipboard blocked. Select the text and copy it manually.', copied ? 'success' : 'error');
  }

  const dialogRef = useRef<HTMLDialogElement>(null);
  const required = confirmState?.requireText || '';
  const canAccept = !required || typed.trim().toLowerCase() === required.toLowerCase();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (confirmState && !dialog.open) dialog.showModal();
    if (!confirmState && dialog.open) dialog.close();
  }, [confirmState]);

  return (
    <UiContext.Provider value={{ toast, confirm, copyText }}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {toasts.map((item) => (
          <div key={item.id} className={`toast toast-${item.kind}`}>
            <span>{item.message}</span>
            {item.action ? (
              <button
                type="button"
                className="toast-action"
                onClick={() => {
                  item.action?.run();
                  setToasts((current) => current.filter((toastItem) => toastItem.id !== item.id));
                }}
              >
                {item.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      <dialog
        ref={dialogRef}
        className="confirm-dialog"
        aria-labelledby="br-confirm-title"
        onClose={() => {
          if (confirmState) closeConfirm(false);
        }}
      >
        {confirmState ? (
          <form
            className="confirm-card"
            onSubmit={(event) => {
              event.preventDefault();
              if (canAccept) closeConfirm(true);
            }}
          >
            <h3 id="br-confirm-title">{confirmState.title}</h3>
            <p>{confirmState.message}</p>
            {required ? (
              <div className="confirm-typed">
                <label htmlFor="br-confirm-input">
                  Type <strong>{required}</strong> to confirm
                </label>
                <input
                  id="br-confirm-input"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={typed}
                  autoFocus
                  onChange={(event) => setTyped(event.target.value)}
                />
              </div>
            ) : null}
            <div className="confirm-actions">
              <button className="btn btn-secondary" type="button" onClick={() => closeConfirm(false)}>
                Cancel
              </button>
              <button className={`btn ${confirmState.danger ? 'btn-danger' : 'btn-primary'}`} type="submit" disabled={!canAccept}>
                {confirmState.confirmLabel || 'Confirm'}
              </button>
            </div>
          </form>
        ) : null}
      </dialog>
    </UiContext.Provider>
  );
}

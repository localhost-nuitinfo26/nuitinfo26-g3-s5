import { useEffect, useId, useRef, type ReactNode, type KeyboardEvent } from 'react';
import { X, FolderOpen, AlertCircle, CircleCheck, CircleDashed, Pause, LoaderCircle } from 'lucide-react';
import { statusLabel, type Status } from './data';
import { ApiError } from './api';
import { useLocale } from './locale';
export function Brand({ compact = false }: { compact?: boolean }) {
  return <img src="/images/flaktgroup-logo.webp" alt="FläktGroup" width="472" height="236" className={`brand-logo object-contain ${compact ? 'w-32' : 'w-44'}`}/>;
}
export function Badge({ status }: { status: Status }) {
  const { t } = useLocale();
  const tone = status === 'ACTIVE' ? 'bg-success-soft text-success' : ['ON_HOLD_HARDWARE', 'REMINDER_SENT', 'MAILBOX_MONITORING'].includes(status) ? 'bg-warning-soft text-warning' : status === 'REJECTED' ? 'bg-danger-soft text-danger' : 'bg-info-soft text-info';
  const Icon = status === 'ACTIVE' || status === 'CLOSED' ? CircleCheck : status === 'ON_HOLD_HARDWARE' ? Pause : CircleDashed;
  return <span className={`inline-flex items-center gap-2 rounded-sm px-2 py-1 text-xs font-semibold ${tone}`}><Icon size={14} aria-hidden="true" className="shrink-0"/>{t(statusLabel(status))}</span>;
}
export function ErrorBanner({ error, retry }: { error: unknown; retry?: () => void }) {
  const { t } = useLocale();
  const key = error instanceof ApiError ? error.code : 'internal_error';
  const message = t(key);
  return <div role="alert" className="notice border-danger bg-danger-soft text-danger"><AlertCircle size={20} aria-hidden="true" className="shrink-0"/><div><p>{message === key ? t('internal_error') : message}</p>{retry && <button className="button mt-3" onClick={retry}>{t('retry')}</button>}</div></div>;
}
export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return <div className="flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center"><FolderOpen aria-hidden="true" className="mb-4 size-8 text-muted"/><h3 className="text-lg font-semibold">{title}</h3><div className="mt-2 max-w-md text-sm text-muted">{children}</div>{action && <div className="mt-5">{action}</div>}</div>;
}
export function Skeleton() {
  const { t } = useLocale();
  return <div role="status" aria-label={t('loading')} className="space-y-6 p-6"><span className="sr-only">{t('loading')}</span>{Array.from({ length: 4 }, (_, i) => <div key={i} aria-hidden="true" className="flex animate-pulse gap-6 border-b border-border pb-6"><div className="h-10 w-10 rounded-md bg-border"/><div className="flex-1 space-y-3"><div className="h-3 w-2/3 rounded-sm bg-border"/><div className="h-3 w-1/3 rounded-sm bg-background"/></div></div>)}</div>;
}
export function Busy({ busy, children }: { busy: boolean; children: ReactNode }) { return <>{busy && <LoaderCircle aria-hidden="true" className="size-4 animate-spin"/>}{children}</>; }
interface ModalProps { title: string; children: ReactNode; onClose: () => void; drawer?: boolean; }
export function Modal({ title, children, onClose, drawer = false }: ModalProps) {
  const { t } = useLocale(); const id = useId(); const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const dialog = ref.current!; const opener = document.activeElement as HTMLElement; dialog.showModal(); return () => { dialog.close(); if (opener?.isConnected) opener.focus(); }; }, []);
  function containFocus(event: KeyboardEvent<HTMLDialogElement>) {
    if (event.key !== 'Tab') return;
    const controls = Array.from(ref.current!.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], [tabindex="0"]')).filter(el => el.getClientRects().length);
    const first = controls[0], last = controls[controls.length - 1];
    if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement as HTMLElement))) { event.preventDefault(); last?.focus(); }
    else if (!event.shiftKey && (document.activeElement === last || !controls.includes(document.activeElement as HTMLElement))) { event.preventDefault(); first?.focus(); }
  }
  return <dialog ref={ref} aria-labelledby={id} onCancel={event => { event.preventDefault(); onClose(); }} onKeyDown={containFocus} className={drawer ? 'dialog drawer' : 'dialog'}><div className="dialog-heading"><h2 id={id} className="min-w-0 break-words text-xl font-semibold">{title}</h2><button className="button shrink-0 px-3" onClick={onClose} aria-label={t('close')}><X size={20}/></button></div><div className="dialog-body">{children}</div></dialog>;
}

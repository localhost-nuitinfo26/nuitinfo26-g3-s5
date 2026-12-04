import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { api, ApiError, saveSession } from './api';
import { actionLabels, type Action, type Session, type User } from './data';
import { Busy, ErrorBanner, Modal } from './components';
import { useLocale } from './locale';

export function LoginForm({ onLogin, email = '' }: { onLogin: (session: Session) => Promise<void>; email?: string }) {
  const { t } = useLocale(); const [busy, setBusy] = useState(false); const [error, setError] = useState<unknown>(null); const [show, setShow] = useState(false);
  const lock = useRef(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current) return; lock.current = true; setBusy(true); setError(null);
    const form = event.currentTarget; const data = new FormData(form);
    try { const result = await api<Session>('/auth/login', 'POST', { email: String(data.get('email')).trim(), password: data.get('password') }); saveSession(result); await onLogin(result); }
    catch (e) { setError(e); } finally { lock.current = false; setBusy(false); }
  }
  return <form id="login-form" onSubmit={submit} className="space-y-5">{error != null && <ErrorBanner error={error}/>}
    <div><label className="label" htmlFor="login-email">{t('email')}</label><input id="login-email" name="email" className="input" type="email" autoComplete="username" defaultValue={email} readOnly={Boolean(email)} maxLength={254} required/></div>
    <div><label className="label" htmlFor="login-password">{t('password')}</label><input id="login-password" name="password" className="input" type={show ? 'text' : 'password'} autoComplete="current-password" maxLength={1024} required/><button type="button" className="quiet mt-1" aria-pressed={show} onClick={() => setShow(!show)}>{t('showPassword')}</button></div>
    <button className="button primary w-full" disabled={busy}><Busy busy={busy}>{t(busy ? 'loading' : 'signin')}</Busy></button>
  </form>;
}

interface WorkflowProps { kind: Action | 'onboard'; user?: User; managers: User[]; onClose: () => void; onSaved: (user: User) => void; disabled: boolean; }
export function WorkflowForm({ kind, user, managers, onClose, onSaved, disabled }: WorkflowProps) {
  const { t, date } = useLocale(); const [busy, setBusy] = useState(false); const lock = useRef(false); const [error, setError] = useState<unknown>(null); const [errors, setErrors] = useState<Record<string, string>>({});
  const [available, setAvailable] = useState('true'); const [plan, setPlan] = useState('STANDARD');
  const [zone, setZone] = useState(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'); const [lang, setLang] = useState('FR');
  const [departure, setDeparture] = useState(''); const [days, setDays] = useState('30');
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  function field(name: string, type = 'text', options: { optional?: boolean; children?: ReactNode; max?: number; min?: number; help?: string } = {}) {
    const id = `f-${name}`, invalid = Boolean(errors[name]);
    const label = name === 'comment' && !options.optional ? t('reason') : t(name);
    return <div key={name}><label className="label" htmlFor={id}>{label}{options.optional ? name === 'comment' ? '' : ` (${t('optional')})` : ' *'}</label>{options.children || <input className="input" id={id} name={name} type={type} required={!options.optional} maxLength={options.max} minLength={options.min} aria-invalid={invalid} aria-describedby={invalid ? `${id}-error` : options.help ? `${id}-help` : undefined}/>}{options.help && <p id={`${id}-help`} className="mt-2 text-xs text-muted">{options.help}</p>}{invalid && <p id={`${id}-error`} className="mt-2 text-sm text-danger">{errors[name]}</p>}</div>;
  }
  const hints: Partial<Record<Action, string>> = { reject: 'rejectHint', 'resolve-hardware': 'resolveHint', activate: 'activateHint', offboard: 'scheduledOffboardHint', 'simulate-departure': 'simulateDepartureHint', 'simulate-reminder': 'simulateHint', 'confirm-closure': 'closureHint' };
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (lock.current || disabled) return;
    const form = event.currentTarget; const next: Record<string, string> = {};
    for (const control of Array.from(form.elements)) {
      if (control instanceof HTMLInputElement || control instanceof HTMLSelectElement || control instanceof HTMLTextAreaElement) {
        if (!control.validity.valid || (control.required && !control.value.trim())) next[control.name] = t(control.validity.typeMismatch ? 'emailError' : 'requiredError');
      }
    }
    if (Object.keys(next).length) { setErrors(next); (form.elements.namedItem(Object.keys(next)[0]) as HTMLElement)?.focus(); return; }
    const values = Object.fromEntries(new FormData(form)); let payload: Record<string, unknown> = {};
    try {
      if (kind === 'onboard') {
        payload = { full_name: String(values.full_name).trim(), email: String(values.email).trim(), manager_id: Number(values.manager_id), start_date: new Date(String(values.start_date)).toISOString(), department: values.department || null, country: values.country || null, timezone: zone, preferred_language: lang };
      } else if (kind === 'hardware-check') payload = { is_available: available === 'true', comment: values.comment || '' };
      else if (kind === 'reject') payload = { reason: values.reason };
      else if (kind === 'resolve-hardware') payload = { comment: values.comment || '' };
      else if (kind === 'offboard') payload = { departure_date: new Date(departure).toISOString(), retention_plan: plan, retention_days: Number(days), retention_legal_basis: values.retention_legal_basis, retention_purpose: values.retention_purpose };
      lock.current = true; setBusy(true); setError(null); setErrors({});
      const result = await api<User | {user: User}>(kind === 'onboard' ? '/workflow/onboard' : `/workflow/${user!.id}/${kind}`, 'POST', payload);
      onSaved('user' in result ? result.user : result);
    } catch (e) {
      setError(e);
      if (e instanceof ApiError) { const fieldErrors: Record<string, string> = {}; for (const item of e.details) fieldErrors[item.field] = t('validation_error'); if (e.code === 'duplicate_email') fieldErrors.email = t('duplicate_email'); setErrors(fieldErrors); }
    } finally { lock.current = false; setBusy(false); }
  }
  return <Modal title={t(kind === 'onboard' ? 'newCase' : actionLabels[kind])} onClose={() => { if (!lock.current) onClose(); }}>
    <p className="mb-6 text-sm text-muted">{kind === 'onboard' ? t('required') : t(hints[kind] || 'checkHardware')}</p>
    <form onSubmit={submit} noValidate className="space-y-5">
      {error != null && <ErrorBanner error={error}/>}
      <fieldset disabled={busy || disabled} className="min-w-0 space-y-5">
      {kind === 'onboard' && <>
        {field('full_name', 'text', { max: 200 })}{field('email', 'email', { max: 254 })}
        {field('manager_id', 'text', { children: <select id="f-manager_id" name="manager_id" className="input" required aria-invalid={Boolean(errors.manager_id)} aria-describedby={errors.manager_id ? 'f-manager_id-error' : undefined}><option value="">{t('select')}</option>{managers.map(manager => <option key={manager.id} value={manager.id}>{manager.full_name} · {manager.country}</option>)}</select> })}
        {managers.length === 0 && <p role="status" className="text-sm text-warning">{t('noManagers')}</p>}
        {field('department', 'text', { optional: true, max: 120 })}
        {field('country', 'text', { optional: true, help: t('countryHint'), children: <select id="f-country" name="country" className="input" onChange={event => { const suggestions: Record<string, [string, string]> = { France: ['Europe/Paris', 'FR'], Germany: ['Europe/Berlin', 'EN'], USA: ['America/New_York', 'EN'], Sweden: ['Europe/Stockholm', 'EN'] }; const suggestion = suggestions[event.target.value]; if (suggestion) { setZone(suggestion[0]); setLang(suggestion[1]); } }}><option value="">{t('select')}</option>{['France', 'Germany', 'USA', 'Sweden'].map(country => <option key={country}>{country}</option>)}</select> })}
        {field('start_date', 'datetime-local', { help: `${t('localTime')} ${localZone}` })}
        {field('timezone', 'text', { help: t('timezoneHelp'), children: <input id="f-timezone" name="timezone" className="input" value={zone} onChange={event => setZone(event.target.value)} required aria-invalid={Boolean(errors.timezone)} aria-describedby={errors.timezone ? 'f-timezone-error' : 'f-timezone-help'}/> })}
        {field('preferred_language', 'text', { children: <select id="f-preferred_language" className="input" value={lang} onChange={event => setLang(event.target.value)}><option value="FR">Français</option><option value="EN">English</option></select> })}
      </>}
      {kind === 'hardware-check' && <>
        {field('is_available', 'text', { children: <select id="f-is_available" className="input" value={available} onChange={event => setAvailable(event.target.value)}><option value="true">{t('accept')}</option><option value="false">{t('hold')}</option></select> })}
        {field('comment', 'text', { optional: available === 'true', min: available === 'false' ? 3 : undefined, max: 2000 })}
      </>}
      {kind === 'resolve-hardware' && field('comment', 'text', { optional: true, max: 2000 })}
      {kind === 'reject' && field('reason', 'text', { min: 3, max: 2000 })}
      {kind === 'offboard' && <>
        {field('departure_date', 'text', { help: `${t('localTime')} ${localZone}`, children: <input id="f-departure_date" name="departure_date" className="input" type="datetime-local" required value={departure} onChange={event => setDeparture(event.target.value)} aria-invalid={Boolean(errors.departure_date)} aria-describedby={errors.departure_date ? 'f-departure_date-error' : 'f-departure_date-help'}/> })}
        {field('retention_plan', 'text', { children: <select id="f-retention_plan" className="input" value={plan} onChange={event => { setPlan(event.target.value); setDays(event.target.value === 'STANDARD' ? '30' : '90'); }}><option value="STANDARD">{t('standardRetention')}</option><option value="LONG">{t('longRetention')}</option></select> })}
        {field('retention_days', 'text', { children: <select id="f-retention_days" className="input" value={days} onChange={event => setDays(event.target.value)}>{(plan === 'STANDARD' ? [30] : [90, 180, 365]).map(day => <option key={day} value={day}>{day} {t('days')}</option>)}</select> })}
        {field('retention_legal_basis', 'text', { help: t('retentionBasisHelp'), children: <select id="f-retention_legal_basis" name="retention_legal_basis" className="input" required aria-invalid={Boolean(errors.retention_legal_basis)} aria-describedby={errors.retention_legal_basis ? 'f-retention_legal_basis-error' : 'f-retention_legal_basis-help'}><option value="">{t('select')}</option>{['a','b','c','d','e','f'].map(key => <option key={key} value={`6(1)(${key})`}>{t(`basis6${key}`)}</option>)}</select> })}
        {field('retention_purpose', 'text', { help: t('retentionPurposeHelp'), children: <textarea className="input" id="f-retention_purpose" name="retention_purpose" rows={3} minLength={10} maxLength={1000} required aria-invalid={Boolean(errors.retention_purpose)} aria-describedby={errors.retention_purpose ? 'f-retention_purpose-error' : 'f-retention_purpose-help'}/> })}
        {departure && Number.isFinite(new Date(departure).getTime()) && <p className="rounded-md bg-info-soft p-4 text-sm text-info">{t('mailboxEnd')} : {date(new Date(new Date(departure).getTime() + Number(days) * 86400000).toISOString(), localZone)} · {localZone}</p>}
      </>}
      {['offboard', 'confirm-closure', 'simulate-departure', 'reject'].includes(kind) && <div><label className="flex min-h-11 items-start gap-3 text-sm"><input className="mt-1 size-5 shrink-0 accent-accent" type="checkbox" name="acknowledge" required aria-invalid={Boolean(errors.acknowledge)}/>{t('acknowledge')}</label>{errors.acknowledge && <p className="text-sm text-danger">{errors.acknowledge}</p>}</div>}
      </fieldset>
      <div className="action-bar"><button type="button" className="button" disabled={busy} onClick={onClose}>{t('cancel')}</button><button className="button primary" disabled={busy || disabled || (kind === 'onboard' && managers.length === 0)}><Busy busy={busy}>{t(busy ? 'saving' : kind === 'onboard' ? 'create' : 'confirmAction')}</Busy></button></div>
    </form>
  </Modal>;
}

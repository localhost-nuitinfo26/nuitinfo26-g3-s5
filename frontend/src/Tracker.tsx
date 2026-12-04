import { Check, CircleDashed, LoaderCircle, Pause, Send, ShieldCheck, XCircle, Radio } from 'lucide-react';
import { trackOf, type Status, type Track } from './data';
import { useLocale } from './locale';

const order: Track[] = ['sent', 'progress', 'paused', 'validated'];
const labels: Record<Track, string> = { sent: 'trackSent', progress: 'trackProgress', paused: 'trackPaused', validated: 'trackValidated' };
const icons = { sent: Send, progress: LoaderCircle, paused: Pause, validated: ShieldCheck };

/** Requester-facing progress: sent → in progress → paused → validated. Text always carries the state, colour is secondary. */
export function RequestTracker({ status, syncedAt, zone }: { status: Status; syncedAt: number | null; zone: string }) {
  const { t, language } = useLocale();
  const info = trackOf(status);
  const time = syncedAt ? new Intl.DateTimeFormat(language, { timeStyle: 'medium', timeZone: zone }).format(syncedAt) : null;
  const stateOf = (key: Track) => {
    if (info.rejected) return key === 'sent' ? 'done' : 'upcoming';
    if (key === info.current) return key === 'validated' ? 'done' : 'current';
    if (info.reached.includes(key)) return 'done';
    return key === 'paused' ? 'na' : 'upcoming';
  };
  const visible = order.map(key => key === 'validated' && info.rejected ? 'rejected' as const : key);
  const current = info.rejected ? t('trackRejected') : info.current ? t(labels[info.current]) : '';
  return <section className="tracker" aria-labelledby="tracker-title">
    <div className="tracker-head">
      <h3 id="tracker-title" className="text-lg font-semibold">{t('trackTitle')}</h3>
      {time && <p className="live-pill"><Radio size={14} aria-hidden="true"/><span>{t('synced')} {time}</span><span className="sr-only"> · {t('liveUpdate')}</span></p>}
    </div>
    <p role="status" className="sr-only">{t('trackStatusLive')} {current}</p>
    <ol className="track">
      {visible.map(key => {
        const rejected = key === 'rejected'; const state = rejected ? 'rejected' : stateOf(key);
        const Icon = rejected ? XCircle : state === 'done' && key !== 'validated' ? Check : icons[key];
        const text = rejected ? t('trackRejected') : t(labels[key]);
        const stateText = rejected ? t('trackNow') : state === 'current' ? t('trackNow') : state === 'done' ? t('trackDone') : state === 'na' ? t('trackNotConcerned') : t('trackNext');
        return <li key={key} className={`track-item ${state}`} aria-current={state === 'current' || rejected || (key === 'validated' && state === 'done' && info.current === 'validated') ? 'step' : undefined}>
          <span className="track-dot" aria-hidden="true"><Icon size={18}/></span>
          <span className="track-text"><strong>{text}</strong><small>{stateText}</small></span>
        </li>;
      })}
    </ol>
    <p className={`track-hint ${info.rejected ? 'danger' : info.current === 'paused' ? 'warning' : ''}`}>{info.rejected ? <XCircle size={18} aria-hidden="true"/> : info.current === 'paused' ? <Pause size={18} aria-hidden="true"/> : <CircleDashed size={18} aria-hidden="true"/>}<span>{t(info.hint)}</span></p>
  </section>;
}

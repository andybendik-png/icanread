import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useAllSessions } from './ParentLayout';
import { Card, SyncBadge } from '../../components/ui';
import { Icon } from '../../components/icons';
import { creditedMinutes } from '../../domain/ledger';
import type { ReadingSession } from '../../domain/types';

export function ReviewQueue() {
  const { kids, queue, profile } = useApp();
  const { t, i18n } = useTranslation();
  const sessions = useAllSessions();
  if (!sessions || !profile) return <p className="muted">{t('common.loading')}</p>;
  const pending = sessions.filter((s) => s.review_status === 'pending');
  const kidOf = (s: ReadingSession) => kids.find((k) => k.id === s.kid_id);
  const fmt = new Intl.DateTimeFormat(i18n.language === 'da' ? 'da-DK' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

  const renderRow = (s: ReadingSession, i: number) => {
    const kid = kidOf(s);
    const sync = queue.get(s.id);
    const inQueue = queue.pending().some((p) => p.id === s.id);
    const body = (
      <motion.div key={s.id} className={`session-row ${inQueue ? 'disabled' : ''}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.03 }}>
        <span className="avatar-dot" data-kid-theme={kid?.theme}>
          {kid?.name[0] ?? '?'}
        </span>
        <div className="session-main">
          <strong>{kid?.name ?? '—'}</strong> · {s.book_title}
          <div className="muted small">
            {fmt.format(new Date(s.created_at))} · {Math.round(s.recorded_seconds / 60)} {t('common.min')} <Icon.Mic size={12} /> · {Math.round(s.active_speech_seconds / 60)} {t('common.min')} <Icon.Waveform size={12} />
            {!s.transcript && !inQueue && <> · {t('parent.transcribing')}</>}
          </div>
        </div>
        <div className="session-side">
          <span className={`status status-${s.review_status}`}>{t(`parent.status.${s.review_status}`)}</span>
          {s.review_status !== 'pending' ? (
            <span className="small">
              {t('review.credited')}: <strong>{s.credited_minutes}m</strong>
            </span>
          ) : (
            profile.approval_mode === 'provisional' && <span className="small muted">~{creditedMinutes(s, 'provisional')}m</span>
          )}
          {sync && sync !== 'uploaded' && <SyncBadge status={sync} />}
        </div>
      </motion.div>
    );
    return inQueue ? body : <Link key={s.id} to={`/parent/review/${s.id}`} className="session-link">{body}</Link>;
  };

  return (
    <div className="stack">
      <section>
        <h2 className="section-title">
          {t('parent.queue')} <span className="count">{pending.length}</span>
        </h2>
        {pending.length === 0 ? (
          <Card className="empty"><Icon.Check size={20} /> {t('parent.nothingPending')}</Card>
        ) : (
          <div className="session-list">{pending.map(renderRow)}</div>
        )}
      </section>
      <section>
        <h2 className="section-title">{t('parent.activity')}</h2>
        {sessions.length === 0 ? (
          <p className="muted">{t('parent.noSessions')}</p>
        ) : (
          <div className="session-list">{sessions.slice(0, 50).map(renderRow)}</div>
        )}
      </section>
    </div>
  );
}

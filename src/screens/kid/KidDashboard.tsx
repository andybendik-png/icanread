import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useKidData, useStatsCache } from '../../state/useKidData';
import { useLang } from '../../i18n/useLang';
import { Bar, Btn, Card, CssMascot, Modal, Ring, SyncBadge } from '../../components/ui';
import { Stage3D } from '../../three/GLRoot';
import { Mascot, StageRig, type Mood } from '../../three/Mascot';
import { FloatingStuff } from '../../three/Effects';
import { findOrphanDrafts, deleteDraft } from '../../audio/recorder';
import type { RecordingDraft } from '../../data/idb';
import { isReviewed, XP_RULES } from '../../domain/ledger';
import { dayKey } from '../../lib/date';

export function KidDashboard() {
  const { kidId } = useParams();
  const { kids, user, queue, repo, toast, ready } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const data = useKidData(kidId);
  const { kid, stats } = data;
  const loc = useLocation();
  const [picking, setPicking] = useState(() => !!(loc.state as { pick?: boolean } | null)?.pick);
  const [orphans, setOrphans] = useState<RecordingDraft[]>([]);
  useLang(kid?.language);
  useStatsCache(kid, stats);

  useEffect(() => {
    if (kidId) void findOrphanDrafts(kidId).then(setOrphans);
  }, [kidId]);

  if (ready && !kids.find((k) => k.id === kidId)) return <Navigate to="/profiles" replace />;
  if (!kid || !stats) return <div className="screen" />;

  const mood: Mood = stats.goalMet ? (stats.streak.current >= 3 ? 'party' : 'happy') : stats.todayMinutes > 0 ? 'idle' : 'sleepy';
  const today = dayKey(Date.now());
  const todaySessions = data.sessions.filter((s) => dayKey(s.created_at) === today);
  const praise = data.sessions.filter((s) => isReviewed(s) && (s.parent_note || s.bonus_stars > 0)).slice(0, 5);
  const left = Math.max(0, stats.goalMinutes - stats.todayMinutes);

  return (
    <div className="screen kid" style={{ ['--kid' as string]: kid.avatar_config.color, ['--kid-soft' as string]: kid.avatar_config.accent }}>
      <header className="kid-top">
        <button className="chip chip-btn" onClick={() => nav('/profiles')} aria-label={t('kid.switchProfile')}>
          ⇆ {t('kid.switchProfile')}
        </button>
        <div className="chip chip-level">
          ⭐ {t('kid.level', { level: stats.level })} · {t(`levels.${stats.level}`)}
        </div>
      </header>

      {orphans.map((o) => (
        <Card key={o.id} className="recover">
          <span>{t('kid.recover', { min: Math.max(1, Math.round(o.recordedSeconds / 60)) })}</span>
          <div className="row">
            <Btn
              size="sm"
              onClick={async () => {
                await queue.enqueue(o, null, user!.id);
                setOrphans((x) => x.filter((d) => d.id !== o.id));
              }}
            >
              {t('kid.recoverYes')}
            </Btn>
            <Btn
              size="sm"
              tone="white"
              onClick={async () => {
                await deleteDraft(o.id);
                setOrphans((x) => x.filter((d) => d.id !== o.id));
              }}
            >
              {t('kid.recoverNo')}
            </Btn>
          </div>
        </Card>
      ))}

      <section className="kid-hero">
        <Stage3D className="companion-stage" fallback={<CssMascot avatar={kid.avatar_config} mood={mood} size={170} />}>
          <StageRig z={5.2} />
          <Mascot avatar={kid.avatar_config} mood={mood} />
          <FloatingStuff count={stats.goalMet ? 18 : 10} intensity={stats.goalMet ? 1 : 0.4} />
        </Stage3D>
        <div className="hero-copy">
          <h1>{t('kid.hello', { name: kid.name })}</h1>
          <Ring value={stats.todayMinutes / Math.max(1, stats.goalMinutes)} color={stats.goalMet ? 'var(--gold)' : 'var(--kid)'}>
            <strong className="ring-num">{stats.todayMinutes}</strong>
            <span className="ring-sub">/ {stats.goalMinutes} {t('common.min')}</span>
          </Ring>
          <p className="goal-text">{stats.goalMet ? t('kid.goalMet') : t('kid.minLeft', { count: left })}</p>
        </div>
      </section>

      <Btn tone="green" size="xl" block className="start-btn" onClick={() => setPicking(true)}>
        📖 {t('kid.startReading')}
      </Btn>

      {todaySessions.length > 0 && (
        <div className="today-strip">
          {todaySessions.slice(0, 4).map((s) => (
            <span key={s.id} className="today-pill">
              {s.book_title} · {Math.round(s.active_speech_seconds / 60)}m <SyncBadge status={queue.get(s.id) ?? (s.audio_storage_path ? 'uploaded' : undefined)} />
            </span>
          ))}
          {stats.pendingCount > 0 && <span className="muted small">{t('kid.pendingNote', { count: stats.pendingCount })}</span>}
        </div>
      )}

      <div className="stat-grid">
        <Card className="stat stat-streak">
          <motion.div className="flame" animate={stats.streak.current > 0 ? { scale: [1, 1.15, 1] } : {}} transition={{ repeat: Infinity, duration: 1.6 }}>
            {stats.streak.current > 0 ? '🔥' : '🪵'}
          </motion.div>
          <div>
            <strong className="stat-num">{stats.streak.current}</strong>
            <span className="stat-label">{t('kid.streak')}</span>
          </div>
          <div className="freezes" title={t('kid.freezeHint')}>
            {Array.from({ length: XP_RULES.maxFreezes }, (_, i) => (
              <span key={i} className={`freeze ${i < stats.streak.freezesAvailable ? 'on' : ''}`}>
                🧊
              </span>
            ))}
            <span className="stat-label">{t('kid.freezes')}</span>
          </div>
        </Card>
        <Card className="stat stat-xp">
          <div className="xp-top">
            <strong className="stat-num">{stats.xp}</strong>
            <span className="stat-label">{t('kid.xp')}</span>
          </div>
          <Bar value={stats.levelProgress} color="var(--purple)" />
          <span className="stat-label">
            {stats.levelNextXp === null ? t('kid.maxLevel') : t('kid.xpToNext', { count: stats.levelNextXp - stats.xp })}
          </span>
        </Card>
        <Card className="stat">
          <strong className="stat-num">{stats.totalCreditedMinutes}</strong>
          <span className="stat-label">{t('kid.totalMinutes')}</span>
        </Card>
        <Card className="stat">
          <strong className="stat-num">{stats.booksFinished}</strong>
          <span className="stat-label">{t('kid.booksDone')}</span>
        </Card>
      </div>

      <section>
        <h2 className="section-title">🎁 {t('kid.rewards')}</h2>
        {data.rewards.filter((r) => r.progress.status !== 'fulfilled').length === 0 && <p className="muted">{t('kid.noRewards')}</p>}
        <div className="reward-list">
          {data.rewards
            .filter((r) => r.progress.status !== 'fulfilled')
            .map((r) => {
              const st = r.progress.status;
              return (
                <Card key={r.id} className={`reward reward-${st}`}>
                  <div className="reward-head">
                    <strong>{r.title}</strong>
                    <span className="muted small">
                      {t(`rewards.progress_${r.type}`, { value: Math.min(r.progress.value, r.progress.target), target: r.progress.target, min: r.min_daily_minutes ?? 0 })}
                    </span>
                  </div>
                  {r.description && <p className="muted small">{r.description}</p>}
                  <Bar value={r.progress.ratio} color={st === 'unlocked' ? 'var(--gold)' : 'var(--blue)'} />
                  {st === 'unlocked' && (
                    <motion.div animate={{ scale: [1, 1.04, 1] }} transition={{ repeat: Infinity, duration: 1.2 }}>
                      <Btn
                        tone="yellow"
                        block
                        onClick={async () => {
                          await repo.claimReward(r.id);
                          toast(t('toast.rewardClaimed'));
                        }}
                      >
                        🎉 {t('rewards.claim')}
                      </Btn>
                    </motion.div>
                  )}
                  {st === 'claimed' && <p className="claimed-note">✅ {t('rewards.claimed')}</p>}
                </Card>
              );
            })}
        </div>
      </section>

      <section>
        <h2 className="section-title">💌 {t('kid.praise')}</h2>
        {praise.length === 0 ? (
          <p className="muted">{t('kid.noPraise')}</p>
        ) : (
          <div className="praise-list">
            {praise.map((s) => (
              <motion.div key={s.id} className="praise" initial={{ rotate: -1, y: 10, opacity: 0 }} animate={{ rotate: 0, y: 0, opacity: 1 }}>
                <div className="praise-stars">{'⭐'.repeat(s.bonus_stars)}</div>
                {s.parent_note && <p>“{s.parent_note}”</p>}
                <span className="muted small">{s.book_title}</span>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      <BookPicker open={picking} onClose={() => setPicking(false)} kidId={kid.id} books={data.books} />
    </div>
  );
}

function BookPicker({ open, onClose, kidId, books }: { open: boolean; onClose: () => void; kidId: string; books: { id: string; title: string; status: string }[] }) {
  const { repo, toast } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [title, setTitle] = useState('');
  const reading = books.filter((b) => b.status === 'reading');

  const go = (bookId: string) => nav(`/kid/${kidId}/record?book=${bookId}`);

  return (
    <Modal open={open} onClose={onClose} title={t('books.pick')}>
      <div className="book-list">
        {reading.map((b, i) => (
          <motion.button key={b.id} className="book-btn" style={{ ['--hue' as string]: (i * 67) % 360 }} whileTap={{ scale: 0.96, y: 3 }} onClick={() => go(b.id)}>
            <span className="book-spine" />
            {b.title}
          </motion.button>
        ))}
      </div>
      <form
        className="new-book"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!title.trim()) return;
          const b = await repo.addBook(kidId, title);
          toast(t('toast.bookAdded'));
          setTitle('');
          go(b.id);
        }}
      >
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('books.placeholder')} aria-label={t('books.newBook')} maxLength={120} />
        <Btn type="submit" tone="blue" disabled={!title.trim()}>
          ＋ {t('books.addBook')}
        </Btn>
      </form>
    </Modal>
  );
}

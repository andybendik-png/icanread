import { useEffect, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useKidData, useStatsCache } from '../../state/useKidData';
import { useLang } from '../../i18n/useLang';
import { Bar, Btn, Card, CssTome, Modal, RankBadge, Ring, SyncBadge, ThemePicker } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Stage3D } from '../../three/GLRoot';
import { Tome, TomeRig } from '../../three/Tome';
import { findOrphanDrafts, deleteDraft } from '../../audio/recorder';
import type { RecordingDraft } from '../../data/idb';
import { isReviewed, XP_RULES } from '../../domain/ledger';
import { dayKey } from '../../lib/date';
import { useDocumentTheme } from '../../theme/palette';
import type { Book } from '../../domain/types';

export function KidDashboard() {
  const { kidId } = useParams();
  const { kids, user, queue, repo, toast, ready } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const loc = useLocation();
  const data = useKidData(kidId);
  const { kid, stats } = data;
  const [picking, setPicking] = useState(() => !!(loc.state as { pick?: boolean } | null)?.pick);
  const [orphans, setOrphans] = useState<RecordingDraft[]>([]);
  const [hover, setHover] = useState(false);
  useLang(kid?.language);
  useDocumentTheme(kid?.theme);
  useStatsCache(kid, stats);

  useEffect(() => {
    if (kidId) void findOrphanDrafts(kidId).then(setOrphans);
  }, [kidId]);

  if (ready && !kids.find((k) => k.id === kidId)) return <Navigate to="/profiles" replace />;
  if (!kid || !stats) return <div className="screen" />;

  const today = dayKey(Date.now());
  const todaySessions = data.sessions.filter((s) => dayKey(s.created_at) === today);
  const praise = data.sessions.filter((s) => isReviewed(s) && (s.parent_note || s.bonus_stars > 0)).slice(0, 6);
  const left = Math.max(0, stats.goalMinutes - stats.todayMinutes);
  const rewards = data.rewards.filter((r) => r.progress.status !== 'fulfilled');
  const mode = stats.todayMinutes === 0 ? 'sleepy' : 'idle';

  return (
    <div className="screen kid">
      <header className="hud-top">
        <button className="chip chip-btn" onClick={() => nav('/profiles')}>
          <Icon.Swap size={18} /> {t('kid.switchProfile')}
        </button>
        <ThemePicker
          compact
          value={kid.theme}
          onChange={async (th) => {
            await repo.setKidTheme(kid.id, th);
            toast(t('toast.themeChanged'), 'info');
          }}
        />
      </header>

      {orphans.map((o) => (
        <Card key={o.id} className="recover">
          <Icon.Mic size={22} />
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
              tone="glass"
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

      {/* ---------------- Hero command card ---------------- */}
      <section className="hero-card">
        <div className="hero-stage" onPointerEnter={() => setHover(true)} onPointerLeave={() => setHover(false)}>
          <Stage3D className="tome-stage" fallback={<CssTome mode={mode} size={220} />}>
            <TomeRig theme={kid.theme} />
            <Tome theme={kid.theme} level={stats.level} mode={mode} hovered={hover || stats.goalMet} />
          </Stage3D>
        </div>
        <div className="hero-info">
          <h1 className="hero-title">{t('kid.hello', { name: kid.name })}</h1>
          <RankBadge level={stats.level} title={t(`levels.${stats.level}`)} />
          <div className="hero-goal">
            <Ring value={stats.todayMinutes / Math.max(1, stats.goalMinutes)} gold={stats.goalMet} size={150} stroke={12}>
              <strong className="ring-num">{stats.todayMinutes}</strong>
              <span className="ring-sub">
                / {stats.goalMinutes} {t('common.min')}
              </span>
            </Ring>
            <div className="goal-copy">
              <span className="eyebrow">
                <Icon.Target size={16} /> {t('kid.dailyQuest')}
              </span>
              <strong className={stats.goalMet ? 'goal-done' : ''}>{stats.goalMet ? t('kid.goalMet') : t('kid.minLeft', { count: left })}</strong>
              {todaySessions.length > 0 && (
                <div className="today-list">
                  {todaySessions.slice(0, 3).map((s) => (
                    <span key={s.id} className="today-pill">
                      <span className="today-title">{s.book_title}</span> · {Math.round(s.active_speech_seconds / 60)}m
                      <SyncBadge status={queue.get(s.id) ?? (s.audio_storage_path ? 'uploaded' : undefined)} />
                    </span>
                  ))}
                  {stats.pendingCount > 0 && <span className="muted small">{t('kid.pendingNote', { count: stats.pendingCount })}</span>}
                </div>
              )}
            </div>
          </div>
          <Btn tone="primary" size="xl" className="cta" onClick={() => setPicking(true)}>
            <Icon.Book size={26} /> {t('kid.startReading')}
          </Btn>
        </div>
      </section>

      {/* ---------------- Bento HUD ---------------- */}
      <div className="bento">
        <div className="tile tile-gold tile-streak">
          <div className="tile-icon">
            <motion.span animate={stats.streak.current > 0 ? { scale: [1, 1.12, 1] } : {}} transition={{ repeat: Infinity, duration: 1.6 }}>
              <Icon.Flame size={30} />
            </motion.span>
          </div>
          <div className="tile-body">
            <strong className="tile-num">{stats.streak.current}</strong>
            <span className="tile-label">{t('kid.streak')}</span>
          </div>
          <div className="shields" title={t('kid.freezeHint')}>
            {Array.from({ length: XP_RULES.maxFreezes }, (_, i) => (
              <span key={i} className={`shield ${i < stats.streak.freezesAvailable ? 'on' : ''}`}>
                <Icon.Shield size={18} />
              </span>
            ))}
            <span className="tile-label">{t('kid.freezes')}</span>
          </div>
        </div>
        <div className="tile tile-primary tile-xp">
          <div className="tile-icon">
            <Icon.Bolt size={28} />
          </div>
          <div className="tile-body">
            <strong className="tile-num">
              {stats.xp.toLocaleString()} <small>{t('kid.xp')}</small>
            </strong>
            <Bar value={stats.levelProgress} tone="primary" />
            <span className="tile-label">{stats.levelNextXp === null ? t('kid.maxLevel') : t('kid.xpToNext', { count: stats.levelNextXp - stats.xp })}</span>
          </div>
        </div>
        <div className="tile tile-secondary">
          <div className="tile-icon">
            <Icon.Clock size={26} />
          </div>
          <div className="tile-body">
            <strong className="tile-num">{stats.totalCreditedMinutes}</strong>
            <span className="tile-label">{t('kid.totalMinutes')}</span>
          </div>
        </div>
        <div className="tile tile-secondary">
          <div className="tile-icon">
            <Icon.Book size={26} />
          </div>
          <div className="tile-body">
            <strong className="tile-num">{stats.booksFinished}</strong>
            <span className="tile-label">{t('kid.booksDone')}</span>
          </div>
        </div>
      </div>

      {/* ---------------- Rewards ---------------- */}
      <section>
        <h2 className="section-title">
          <Icon.Chest size={22} /> {t('kid.rewards')}
        </h2>
        <div className="reward-list">
          {rewards.length === 0 && (
            <div className="quest-slot">
              <Icon.Lock size={26} />
              <div>
                <strong>{t('kid.noRewardsTitle')}</strong>
                <p className="muted small">{t('kid.noRewards')}</p>
              </div>
            </div>
          )}
          {rewards.map((r) => {
            const st = r.progress.status;
            return (
              <div key={r.id} className={`reward reward-${st}`}>
                <div className="reward-head">
                  <span className="reward-icon">{st === 'unlocked' ? <Icon.Chest size={22} /> : st === 'claimed' ? <Icon.Check size={20} /> : <Icon.Lock size={20} />}</span>
                  <div>
                    <strong>{r.title}</strong>
                    <span className="muted small">
                      {t(`rewards.progress_${r.type}`, { value: Math.min(r.progress.value, r.progress.target), target: r.progress.target, min: r.min_daily_minutes ?? 0 })}
                    </span>
                  </div>
                </div>
                {r.description && <p className="muted small">{r.description}</p>}
                <Bar value={r.progress.ratio} tone={st === 'active' ? 'secondary' : 'gold'} />
                {st === 'unlocked' && (
                  <motion.div animate={{ scale: [1, 1.03, 1] }} transition={{ repeat: Infinity, duration: 1.4 }}>
                    <Btn
                      tone="gold"
                      block
                      onClick={async () => {
                        await repo.claimReward(r.id);
                        toast(t('toast.rewardClaimed'));
                      }}
                    >
                      <Icon.Sparkle size={18} /> {t('rewards.claim')}
                    </Btn>
                  </motion.div>
                )}
                {st === 'claimed' && <p className="claimed-note">{t('rewards.claimed')}</p>}
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------------- Praise inbox ---------------- */}
      <section>
        <h2 className="section-title">
          <Icon.Scroll size={22} /> {t('kid.praise')}
        </h2>
        {praise.length === 0 ? (
          <div className="quest-slot">
            <Icon.Mail size={26} />
            <p className="muted small">{t('kid.noPraise')}</p>
          </div>
        ) : (
          <div className="praise-list">
            {praise.map((s) => (
              <motion.div key={s.id} className="praise" initial={{ y: 10, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
                <div className="praise-stars">
                  {Array.from({ length: s.bonus_stars }, (_, i) => (
                    <Icon.Star key={i} size={20} />
                  ))}
                </div>
                {s.parent_note && <p>“{s.parent_note}”</p>}
                <span className="muted small">
                  <Icon.Book size={14} /> {s.book_title}
                </span>
              </motion.div>
            ))}
          </div>
        )}
      </section>

      <BookPicker open={picking} onClose={() => setPicking(false)} kidId={kid.id} books={data.books} />
    </div>
  );
}

function BookPicker({ open, onClose, kidId, books }: { open: boolean; onClose: () => void; kidId: string; books: Book[] }) {
  const { repo, toast } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [title, setTitle] = useState('');
  const reading = books.filter((b) => b.status === 'reading');
  const go = (bookId: string) => nav(`/kid/${kidId}/record?book=${bookId}`);

  return (
    <Modal open={open} onClose={onClose} title={t('books.pick')}>
      <div className="book-list">
        {reading.map((b) => (
          <motion.button key={b.id} className="book-btn" whileHover={{ x: 4 }} whileTap={{ scale: 0.97 }} onClick={() => go(b.id)}>
            <span className="book-spine" />
            <span className="book-name">{b.title}</span>
            <Icon.ChevronRight size={20} />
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
        <Btn type="submit" tone="secondary" disabled={!title.trim()}>
          <Icon.Plus size={18} /> {t('books.addBook')}
        </Btn>
      </form>
    </Modal>
  );
}

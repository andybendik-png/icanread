import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useKidData } from '../../state/useKidData';
import { useLang } from '../../i18n/useLang';
import { Btn, CssMascot, Modal, SyncBadge } from '../../components/ui';
import { Stage3D } from '../../three/GLRoot';
import { Mascot, StageRig } from '../../three/Mascot';
import { canRecord, Recorder } from '../../audio/recorder';
import { formatClock } from '../../lib/date';
import type { ReadingSession } from '../../domain/types';

type Phase = 'ready' | 'recording' | 'paused' | 'saving' | 'askBook' | 'error';

export function RecordStudio() {
  const { kidId } = useParams();
  const [params] = useSearchParams();
  const bookId = params.get('book');
  const { user, queue, repo } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const data = useKidData(kidId);
  const { kid, stats } = data;
  const book = data.books.find((b) => b.id === bookId);
  const rec = useRef<Recorder | null>(null);
  const saved = useRef<ReadingSession | null>(null);
  const before = useRef<{ prevXp: number; prevLevel: number; prevGoalMet: boolean } | null>(null);
  const [phase, setPhase] = useState<Phase>('ready');
  const [error, setError] = useState<string | null>(null);
  const [, force] = useState(0);
  const [confirmCancel, setConfirmCancel] = useState(false);
  useLang(kid?.language);

  // UI clock (the recorder keeps its own precise time).
  useEffect(() => {
    if (phase !== 'recording' && phase !== 'paused') return;
    const i = setInterval(() => force((n) => n + 1), 250);
    return () => clearInterval(i);
  }, [phase]);

  // Warn before closing the tab; keep a recoverable draft if the screen is left mid-recording.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (rec.current?.state === 'recording' || rec.current?.state === 'paused') e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      rec.current?.abandon();
    };
  }, []);

  if (!kid || !stats) return <div className="screen" />;

  async function start() {
    if (!canRecord()) {
      setError(t('studio.noRecorder'));
      setPhase('error');
      return;
    }
    const r = new Recorder({ kidId: kid!.id, bookId: book?.id ?? null, bookTitle: book?.title ?? '—' });
    try {
      await r.start();
      rec.current = r;
      before.current = { prevXp: stats!.xp, prevLevel: stats!.level, prevGoalMet: stats!.goalMet };
      setPhase('recording');
    } catch (e) {
      setError((e as Error).name === 'NotAllowedError' ? t('studio.micDenied') : `${t('common.error')} (${(e as Error).message})`);
      setPhase('error');
    }
  }

  async function finish() {
    const r = rec.current;
    if (!r) return;
    setPhase('saving');
    const { draft, blob } = await r.stop();
    rec.current = null;
    // Save locally first (durable outbox), upload continues in the background.
    saved.current = await queue.enqueue(draft, blob, user!.id);
    if (book && book.status === 'reading') setPhase('askBook');
    else goCelebrate(false);
  }

  function goCelebrate(bookFinished: boolean) {
    const s = saved.current!;
    nav(`/kid/${kid!.id}/celebrate/${s.id}`, {
      replace: true,
      state: { ...before.current, bookFinished },
    });
  }

  const r = rec.current;
  const elapsed = r?.elapsed ?? 0;
  const active = r?.activeSeconds ?? 0;
  const level = () => rec.current?.level ?? 0;

  return (
    <div className="screen studio" style={{ ['--kid' as string]: kid.avatar_config.color }}>
      <header className="kid-top">
        <button className="chip chip-btn" onClick={() => (phase === 'recording' || phase === 'paused' ? setConfirmCancel(true) : nav(`/kid/${kid.id}`))}>
          ✕
        </button>
        <div className="chip">📖 {book?.title ?? '—'}</div>
      </header>

      <Stage3D className="studio-stage" fallback={<CssMascot avatar={kid.avatar_config} mood={phase === 'recording' ? 'listening' : 'idle'} size={200} />}>
        <StageRig z={4.8} />
        <Mascot avatar={kid.avatar_config} mood={phase === 'recording' ? 'listening' : phase === 'paused' ? 'sleepy' : 'idle'} level={level} scale={1.1} />
      </Stage3D>

      <div className="studio-panel">
        <div className={`timer ${phase === 'recording' ? 'live' : ''}`}>{formatClock(elapsed)}</div>
        {(phase === 'recording' || phase === 'paused') && (
          <>
            <div className="meter" aria-hidden>
              <motion.div className="meter-fill" animate={{ scaleX: Math.max(0.03, r?.level ?? 0) }} transition={{ duration: 0.1 }} />
            </div>
            <p className="studio-hint">
              {phase === 'paused' ? t('studio.paused') : r?.speaking ? t('studio.speaking') : t('studio.quiet')}
              <span className="muted small"> · {t('studio.reading')}: {formatClock(active)}</span>
            </p>
          </>
        )}
        {phase === 'ready' && <p className="studio-hint">{t('studio.ready')}</p>}
        {phase === 'error' && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}

        <div className="studio-controls">
          {phase === 'ready' && (
            <motion.div whileTap={{ scale: 0.92 }}>
              <button className="rec-btn" onClick={() => void start()} aria-label={t('studio.start')}>
                <span className="rec-dot" />
              </button>
            </motion.div>
          )}
          {phase === 'recording' && (
            <>
              <Btn tone="white" size="lg" onClick={() => (r?.pause(), setPhase('paused'))}>
                ⏸ {t('studio.pause')}
              </Btn>
              <Btn tone="green" size="lg" onClick={() => void finish()}>
                ✓ {t('studio.finish')}
              </Btn>
            </>
          )}
          {phase === 'paused' && (
            <>
              <Btn tone="blue" size="lg" onClick={() => (r?.resume(), setPhase('recording'))}>
                ▶ {t('studio.resume')}
              </Btn>
              <Btn tone="green" size="lg" onClick={() => void finish()}>
                ✓ {t('studio.finish')}
              </Btn>
            </>
          )}
          {phase === 'saving' && <SyncBadge status="saving" />}
        </div>
      </div>

      <Modal open={phase === 'askBook'} onClose={() => goCelebrate(false)} title={t('studio.finishedBook')}>
        <p className="muted center-text">📖 {book?.title}</p>
        <p className="center-text small">
          <SyncBadge status={saved.current ? queue.get(saved.current.id) : 'saving'} /> {t('studio.savedSafely')}
        </p>
        <div className="row stretch">
          <Btn tone="white" size="lg" onClick={() => goCelebrate(false)}>
            {t('common.no')}
          </Btn>
          <Btn
            tone="green"
            size="lg"
            onClick={async () => {
              if (book) await repo.finishBook(book.id);
              goCelebrate(true);
            }}
          >
            {t('common.yes')} 🎉
          </Btn>
        </div>
      </Modal>

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title={t('studio.cancelConfirm')}>
        <div className="row stretch">
          <Btn tone="white" onClick={() => setConfirmCancel(false)}>
            {t('common.no')}
          </Btn>
          <Btn
            tone="red"
            onClick={async () => {
              await rec.current?.discard();
              rec.current = null;
              nav(`/kid/${kid.id}`);
            }}
          >
            {t('common.yes')}
          </Btn>
        </div>
      </Modal>
    </div>
  );
}

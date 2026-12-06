import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useKidData } from '../../state/useKidData';
import { useLang } from '../../i18n/useLang';
import { Btn, CssTome, Modal, SyncBadge } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Stage3D } from '../../three/GLRoot';
import { Tome, TomeRig } from '../../three/Tome';
import { canRecord, Recorder } from '../../audio/recorder';
import { formatClock } from '../../lib/date';
import { useDocumentTheme } from '../../theme/palette';
import type { ReadingSession } from '../../domain/types';

type Phase = 'ready' | 'recording' | 'paused' | 'saving' | 'askBook' | 'error';

/** Live mic meter: 24 bars reading the recorder level every frame (no React re-render). */
function MicMeter({ level }: { level: () => number }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    const bars = Array.from(ref.current?.children ?? []) as HTMLElement[];
    const tick = () => {
      const l = level();
      const now = performance.now() / 1000;
      bars.forEach((b, i) => {
        const centre = 1 - Math.abs(i - (bars.length - 1) / 2) / (bars.length / 2);
        const h = 0.12 + Math.min(1, l * (0.6 + centre * 0.9) * (0.75 + 0.25 * Math.sin(now * 9 + i * 1.7)));
        b.style.transform = `scaleY(${h.toFixed(3)})`;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [level]);
  return (
    <div className="mic-meter" ref={ref} aria-hidden>
      {Array.from({ length: 24 }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  );
}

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
  const levelRef = useRef(() => rec.current?.level ?? 0);
  useLang(kid?.language);
  useDocumentTheme(kid?.theme);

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
    nav(`/kid/${kid!.id}/celebrate/${s.id}`, { replace: true, state: { ...before.current, bookFinished } });
  }

  const r = rec.current;
  const elapsed = r?.elapsed ?? 0;
  const active = r?.activeSeconds ?? 0;
  const live = phase === 'recording' || phase === 'paused';

  return (
    <div className="screen studio">
      <header className="hud-top">
        <button className="chip chip-btn" aria-label={t('common.back')} onClick={() => (live ? setConfirmCancel(true) : nav(`/kid/${kid.id}`))}>
          <Icon.Close size={18} />
        </button>
        <div className="chip">
          <Icon.Book size={18} /> {book?.title ?? '—'}
        </div>
        {phase === 'recording' ? (
          <span className="rec-pill">
            <span className="rec-blink" /> {t('studio.rec')}
          </span>
        ) : (
          <span />
        )}
      </header>

      <div className={`studio-stage-wrap ${phase === 'recording' ? 'live' : ''}`}>
        <Stage3D className="studio-stage" fallback={<CssTome mode={phase === 'recording' ? 'listening' : 'idle'} size={260} />}>
          <TomeRig theme={kid.theme} z={5} />
          <Tome theme={kid.theme} level={stats.level} mode={phase === 'recording' ? 'listening' : phase === 'paused' ? 'sleepy' : 'idle'} mic={levelRef.current} scale={1.08} />
        </Stage3D>
      </div>

      <div className="studio-panel">
        <div className={`timer ${phase === 'recording' ? 'live' : ''}`}>{formatClock(elapsed)}</div>
        {live && (
          <>
            <MicMeter level={levelRef.current} />
            <p className="studio-hint">
              {phase === 'paused' ? t('studio.paused') : r?.speaking ? t('studio.speaking') : t('studio.quiet')}
              <span className="muted small">
                {' '}
                · {t('studio.reading')} {formatClock(active)}
              </span>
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
            <motion.button className="rec-btn" whileHover={{ scale: 1.04 }} whileTap={{ scale: 0.92 }} onClick={() => void start()} aria-label={t('studio.start')}>
              <Icon.Mic size={44} />
            </motion.button>
          )}
          {phase === 'recording' && (
            <>
              <Btn tone="glass" size="lg" onClick={() => (r?.pause(), setPhase('paused'))}>
                <Icon.Pause size={20} /> {t('studio.pause')}
              </Btn>
              <Btn tone="primary" size="lg" onClick={() => void finish()}>
                <Icon.Check size={20} /> {t('studio.finish')}
              </Btn>
            </>
          )}
          {phase === 'paused' && (
            <>
              <Btn tone="secondary" size="lg" onClick={() => (r?.resume(), setPhase('recording'))}>
                <Icon.Play size={20} /> {t('studio.resume')}
              </Btn>
              <Btn tone="primary" size="lg" onClick={() => void finish()}>
                <Icon.Check size={20} /> {t('studio.finish')}
              </Btn>
            </>
          )}
          {phase === 'saving' && <SyncBadge status="saving" />}
        </div>
      </div>

      <Modal open={phase === 'askBook'} onClose={() => goCelebrate(false)} title={t('studio.finishedBook')}>
        <p className="muted center-text">{book?.title}</p>
        <p className="center-text small">
          <SyncBadge status={saved.current ? queue.get(saved.current.id) : 'saving'} /> {t('studio.savedSafely')}
        </p>
        <div className="row stretch">
          <Btn tone="glass" size="lg" onClick={() => goCelebrate(false)}>
            {t('common.no')}
          </Btn>
          <Btn
            tone="gold"
            size="lg"
            onClick={async () => {
              if (book) await repo.finishBook(book.id);
              goCelebrate(true);
            }}
          >
            <Icon.Trophy size={20} /> {t('common.yes')}
          </Btn>
        </div>
      </Modal>

      <Modal open={confirmCancel} onClose={() => setConfirmCancel(false)} title={t('studio.cancelConfirm')}>
        <div className="row stretch">
          <Btn tone="glass" onClick={() => setConfirmCancel(false)}>
            {t('common.no')}
          </Btn>
          <Btn
            tone="danger"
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

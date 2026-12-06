import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useKidData } from '../../state/useKidData';
import { Btn, Card, Modal } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Waveform } from '../../components/Waveform';
import { computeKidStats, computeRewardProgress } from '../../domain/ledger';
import { formatClock } from '../../lib/date';
import { ParentLockedError } from '../../data/repository';
import type { ReadingSession } from '../../domain/types';

const RATES = [1, 1.5, 2];

export default function ReviewPlayer() {
  const { sessionId } = useParams();
  const { repo, profile, kids, toast, setParentUnlocked, version } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [session, setSession] = useState<ReadingSession | null | undefined>(undefined);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const [current, setCurrent] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(1);
  const [skipSilence, setSkipSilence] = useState(true);
  const [minutes, setMinutes] = useState(0);
  const [note, setNote] = useState('');
  const [stars, setStars] = useState(0);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const data = useKidData(session?.kid_id);

  useEffect(() => {
    void repo.getSession(sessionId!).then((s) => {
      setSession(s);
      if (s) {
        setMinutes(s.review_status === 'pending' ? Math.floor(s.active_speech_seconds / 60) : s.credited_minutes);
        setNote(s.parent_note ?? '');
        setStars(s.bonus_stars);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repo, sessionId]);

  // Keep transcript fresh (it may arrive while the page is open).
  useEffect(() => {
    if (!session || session.transcript) return;
    void repo.getSession(sessionId!).then((s) => s?.transcript && setSession((prev) => (prev ? { ...prev, transcript: s.transcript, transcript_segments: s.transcript_segments, word_count: s.word_count } : prev)));
  }, [version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!session?.audio_storage_path) return;
    let url: string | null = null;
    void repo
      .getAudioUrl(session)
      .then((u) => {
        url = u;
        setAudioUrl(u);
      })
      .catch((e) => {
        if (e instanceof ParentLockedError) setParentUnlocked(false);
      });
    return () => {
      if (url?.startsWith('blob:')) URL.revokeObjectURL(url);
    };
  }, [repo, session?.id, session?.audio_storage_path]); // eslint-disable-line react-hooks/exhaustive-deps

  const duration = session?.recorded_seconds ?? 0;
  const maxMin = Math.max(1, Math.ceil(duration / 60));
  const activeMin = session ? Math.floor(session.active_speech_seconds / 60) : 0;
  const recordedMin = Math.round(duration / 60);

  // Live preview: recompute the kid's whole ledger with this session hypothetically reviewed.
  const preview = useMemo(() => {
    if (!session || !data.kid || !profile || data.loading) return null;
    const mode = profile.approval_mode;
    const hypo: ReadingSession = { ...session, credited_minutes: minutes, review_status: minutes === activeMin ? 'approved' : 'adjusted', bonus_stars: stars };
    const others = data.sessions.filter((s) => s.id !== session.id);
    const now = computeKidStats({ kid: data.kid, sessions: data.sessions, books: data.books, mode });
    const next = computeKidStats({ kid: data.kid, sessions: [...others, hypo], books: data.books, mode });
    const unlocks = data.rewards.filter((r) => r.progress.status === 'active' && computeRewardProgress(r, [...others, hypo], data.books).status === 'unlocked');
    return { now, next, unlocks };
  }, [session, data, profile, minutes, stars, activeMin]);

  if (session === undefined) return <p className="muted">{t('common.loading')}</p>;
  if (session === null) return <p className="muted">404</p>;
  const kid = kids.find((k) => k.id === session.kid_id);

  function seek(sec: number) {
    setCurrent(sec);
    if (audio.current) audio.current.currentTime = sec;
  }
  function nextSpeech() {
    // Inside a silent gap → jump to where reading resumes; otherwise skip past the next gap.
    const gaps = session!.silence_segments;
    const target = gaps.find((g) => current >= g.startSec && current < g.endSec) ?? gaps.find((g) => g.startSec > current);
    if (target) seek(target.endSec);
  }
  function onTime() {
    const a = audio.current;
    if (!a) return;
    let tNow = a.currentTime;
    if (skipSilence && !a.paused) {
      const gap = session!.silence_segments.find((g) => tNow >= g.startSec + 0.3 && tNow < g.endSec - 0.3);
      if (gap) {
        a.currentTime = gap.endSec - 0.2;
        tNow = a.currentTime;
      }
    }
    setCurrent(tNow);
  }

  async function save(status: 'approved' | 'adjusted', mins: number) {
    setSaving(true);
    try {
      await repo.reviewSession(session!.id, { credited_minutes: mins, review_status: status, parent_note: note || null, bonus_stars: stars });
      toast(t('review.saved'));
      nav('/parent');
    } catch (e) {
      if (e instanceof ParentLockedError) setParentUnlocked(false);
      else toast(t('common.error'), 'bad');
    } finally {
      setSaving(false);
    }
  }

  const segs = session.transcript_segments ?? [];
  const activeSeg = segs.findIndex((s) => current >= s.startSec && current < s.endSec);
  const xpDelta = preview ? preview.next.xp - preview.now.xp : 0;

  return (
    <div className="review">
      <button className="link" onClick={() => nav('/parent')}>
        <Icon.ArrowLeft size={16} /> {t('common.back')}
      </button>
      <header className="review-head">
        <span className="avatar-dot big" data-kid-theme={kid?.theme}>
          {kid?.name[0]}
        </span>
        <div>
          <h2>{kid?.name}</h2>
          <p className="muted">
            <Icon.Book size={14} /> {session.book_title} · {new Date(session.created_at).toLocaleString(profile?.language === 'da' ? 'da-DK' : 'en-GB')}
          </p>
        </div>
        <span className={`status status-${session.review_status}`}>{t(`parent.status.${session.review_status}`)}</span>
      </header>

      <div className="review-stats">
        <Card className="mini-stat">
          <strong>{recordedMin} {t('common.min')}</strong>
          <span>{t('review.recorded')}</span>
        </Card>
        <Card className="mini-stat good">
          <strong>{Math.round(session.active_speech_seconds / 60)} {t('common.min')}</strong>
          <span>{t('review.active')}</span>
        </Card>
        <Card className="mini-stat">
          <strong>{session.word_count ?? '—'}</strong>
          <span>{t('review.words')}</span>
        </Card>
      </div>

      <Card className="player">
        <Waveform levels={session.waveform} silence={session.silence_segments} duration={duration} current={current} onSeek={seek} />
        <div className="legend small">
          <span className="lg lg-active" /> {t('review.legendActive')} <span className="lg lg-silent" /> {t('review.legendSilent')}
          <span className="muted"> · {formatClock(current)} / {formatClock(duration)}</span>
        </div>
        {session.audio_pruned_at ? (
          <p className="muted small"><Icon.Broom size={14} /> {t('review.audioPruned')}</p>
        ) : !audioUrl ? (
          <p className="muted small">{t('review.noAudio')}</p>
        ) : null}
        {audioUrl && (
          <audio
            ref={audio}
            src={audioUrl}
            preload="metadata"
            onTimeUpdate={onTime}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => setPlaying(false)}
          />
        )}
        <div className="player-controls">
          <Btn tone="secondary" disabled={!audioUrl} aria-label={playing ? 'pause' : 'play'} onClick={() => (playing ? audio.current?.pause() : (audio.current!.playbackRate = rate, void audio.current?.play()))}>
            {playing ? <Icon.Pause size={20} /> : <Icon.Play size={20} />}
          </Btn>
          <Btn tone="glass" size="sm" onClick={nextSpeech} disabled={!session.silence_segments.length}>
            <Icon.Skip size={16} /> {t('review.jumpSpeech')}
          </Btn>
          <label className="toggle small">
            <input type="checkbox" checked={skipSilence} onChange={(e) => setSkipSilence(e.target.checked)} /> {t('review.skipSilence')}
          </label>
          <div className="seg small" role="radiogroup" aria-label={t('review.playbackRate')}>
            {RATES.map((r) => (
              <button
                key={r}
                className={`seg-opt ${rate === r ? 'on' : ''}`}
                onClick={() => {
                  setRate(r);
                  if (audio.current) audio.current.playbackRate = r;
                }}
              >
                {r}×
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card className="transcript">
        <h3>{t('review.transcript')}</h3>
        {segs.length ? (
          <div className="segments">
            {segs.map((s, i) => (
              <button key={i} className={`tseg ${i === activeSeg ? 'on' : ''}`} onClick={() => seek(s.startSec)}>
                <span className="ts">{formatClock(s.startSec)}</span> {s.text}
              </button>
            ))}
          </div>
        ) : session.transcript ? (
          <p>{session.transcript}</p>
        ) : (
          <p className="muted">{t('review.noTranscript')}</p>
        )}
      </Card>

      <Card className="approve">
        <Btn tone="primary" size="lg" block disabled={saving} onClick={() => void save('approved', activeMin)}>
          <Icon.Check size={20} /> {t('review.approve', { min: activeMin })}
        </Btn>
        <h3>{t('review.adjust')}</h3>
        <div className="presets">
          <Btn size="sm" tone={minutes === activeMin ? 'secondary' : 'glass'} onClick={() => setMinutes(activeMin)}>
            <Icon.Waveform size={16} /> {t('review.useActive', { min: activeMin })}
          </Btn>
          <Btn size="sm" tone={minutes === recordedMin ? 'secondary' : 'glass'} onClick={() => setMinutes(Math.min(maxMin, recordedMin))}>
            <Icon.Mic size={16} /> {t('review.useRecorded', { min: recordedMin })}
          </Btn>
          <Btn size="sm" tone={minutes === 0 ? 'danger' : 'glass'} onClick={() => setMinutes(0)}>
            <Icon.Close size={16} /> {t('review.reject')}
          </Btn>
        </div>
        <div className="slider-row">
          <input type="range" min={0} max={maxMin} value={minutes} onChange={(e) => setMinutes(Number(e.target.value))} aria-label={t('review.credited')} />
          <input type="number" min={0} max={maxMin} value={minutes} onChange={(e) => setMinutes(Math.max(0, Math.min(maxMin, Number(e.target.value) || 0)))} className="num" />
          <span>{t('common.min')}</span>
        </div>
        <label className="field">
          <span>{t('review.stars')}</span>
          <div className="stars">
            {[1, 2, 3].map((n) => (
              <motion.button key={n} whileTap={{ scale: 0.8 }} className={`star ${n <= stars ? 'on' : ''}`} onClick={() => setStars(stars === n ? n - 1 : n)} aria-label={`${n}`}>
                <Icon.Star size={30} />
              </motion.button>
            ))}
          </div>
        </label>
        <label className="field">
          <span>{t('review.note')}</span>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('review.notePlaceholder')} maxLength={200} />
        </label>

        {preview && (
          <div className="impact">
            <span className="impact-title">{t('review.impact')}</span>
            <span className={xpDelta >= 0 ? 'up' : 'down'}>
              <Icon.Bolt size={14} /> {preview.now.xp} → <strong>{preview.next.xp}</strong> ({xpDelta >= 0 ? '+' : ''}
              {xpDelta})
            </span>
            <span>
              <Icon.Shield size={14} /> {preview.now.level} → <strong>{preview.next.level}</strong>
            </span>
            <span>
              <Icon.Flame size={14} /> {preview.now.streak.current} → <strong>{preview.next.streak.current}</strong>
            </span>
            {preview.unlocks.map((r) => (
              <span key={r.id} className="up">
                <Icon.Chest size={14} /> {r.title}
              </span>
            ))}
          </div>
        )}

        <Btn tone="secondary" size="lg" block disabled={saving} onClick={() => void save(minutes === activeMin ? 'approved' : 'adjusted', minutes)}>
          {t('review.saveAdjusted', { min: minutes })}
        </Btn>
        <button className="link danger" onClick={() => setConfirmDelete(true)}>
          <Icon.Trash size={16} /> {t('review.delete')}
        </button>
      </Card>

      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={t('common.confirmDelete')}>
        <div className="row stretch">
          <Btn tone="glass" onClick={() => setConfirmDelete(false)}>
            {t('common.cancel')}
          </Btn>
          <Btn
            tone="danger"
            onClick={async () => {
              await repo.deleteSession(session.id);
              nav('/parent');
            }}
          >
            {t('common.delete')}
          </Btn>
        </div>
      </Modal>
    </div>
  );
}

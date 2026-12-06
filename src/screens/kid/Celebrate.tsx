import { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { animate, motion } from 'framer-motion';
import { useApp } from '../../state/AppContext';
import { useKidData } from '../../state/useKidData';
import { useLang } from '../../i18n/useLang';
import { Btn, Confetti, CssTome, SyncBadge } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Stage3D } from '../../three/GLRoot';
import { Tome, TomeRig } from '../../three/Tome';
import { PALETTES, useDocumentTheme } from '../../theme/palette';
import { ParticleBurst, Trophy } from '../../three/Effects';
import { creditedMinutes, XP_RULES } from '../../domain/ledger';
import { prefersReducedMotion } from '../../lib/webgl';

function CountUp({ to }: { to: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    const c = animate(0, to, { duration: prefersReducedMotion() ? 0 : 1.2, ease: 'easeOut', onUpdate: (x) => setV(Math.round(x)) });
    return () => c.stop();
  }, [to]);
  return <>{v}</>;
}

export function Celebrate() {
  const { kidId, sessionId } = useParams();
  const { profile, queue } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const loc = useLocation();
  const before = (loc.state ?? {}) as { prevXp?: number; prevLevel?: number; prevGoalMet?: boolean; bookFinished?: boolean };
  const { kid, stats, sessions } = useKidData(kidId);
  useLang(kid?.language);
  useDocumentTheme(kid?.theme);
  if (!kid || !stats || !profile) return <div className="screen" />;

  const session = sessions.find((s) => s.id === sessionId);
  const minutes = session ? creditedMinutes(session, profile.approval_mode) : 0;
  const activeMin = session ? Math.round(session.active_speech_seconds / 60) : 0;
  const gained = before.prevXp !== undefined ? Math.max(0, stats.xp - before.prevXp) : (stats.sessionXp[sessionId!] ?? 0);
  const levelUp = before.prevLevel !== undefined && stats.level > before.prevLevel;
  const goalJustMet = before.prevGoalMet === false && stats.goalMet;
  const strict = profile.approval_mode === 'strict';
  const tooShort = session && session.recorded_seconds < 60;
  const pal = PALETTES[kid.theme];

  return (
    <div className="screen celebrate">
      <Confetti count={levelUp ? 90 : 50} />
      <Stage3D className="celebrate-stage" fallback={<CssTome mode="celebrate" size={220} />}>
        <TomeRig theme={kid.theme} z={6.2} y={0.2} />
        <group position={[-1.15, -0.1, 0]} scale={0.85}>
          <Tome theme={kid.theme} level={stats.level} mode="celebrate" />
        </group>
        <group position={[1.4, 0, 0]}>
          <Trophy />
        </group>
        <ParticleBurst colors={[pal.primary, pal.secondary, pal.gold, '#ffffff']} />
      </Stage3D>

      <motion.h1 className="celebrate-title" initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 12 }}>
        {t('celebrate.title')}
      </motion.h1>

      {levelUp && (
        <motion.div className="levelup" initial={{ y: -20, scale: 0.5, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ delay: 0.5, type: 'spring' }}>
          <Icon.Crown size={22} /> {t('celebrate.levelUp')} · {t('kid.level', { level: stats.level })} — {t(`levels.${stats.level}`)}
        </motion.div>
      )}

      <div className="celebrate-stats">
        <motion.div className="big-stat" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.2 }}>
          <strong>
            <CountUp to={strict ? activeMin : minutes} />
          </strong>
          <span>{t('celebrate.minutes')}</span>
        </motion.div>
        <motion.div className="big-stat xp" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ delay: 0.35 }}>
          <strong>
            +<CountUp to={gained} />
          </strong>
          <span>{t('celebrate.xp')}</span>
        </motion.div>
      </div>

      {goalJustMet && <p className="badge-line"><Icon.Target size={20} /> {t('celebrate.goalDone')}</p>}
      {before.bookFinished && <p className="badge-line"><Icon.Book size={20} /> {t('celebrate.bookDone', { xp: XP_RULES.perFinishedBook })}</p>}
      {tooShort && <p className="muted center-text">{t('studio.tooShort')}</p>}
      <p className="muted center-text">
        {strict ? t('celebrate.waiting') : t('celebrate.provisional')} <SyncBadge status={queue.get(sessionId!) ?? (session?.audio_storage_path ? 'uploaded' : undefined)} />
      </p>

      <div className="row stretch celebrate-actions">
        <Btn tone="glass" size="lg" onClick={() => nav(`/kid/${kid.id}`, { replace: true })}>
          <Icon.ArrowLeft size={20} /> {t('celebrate.home')}
        </Btn>
        <Btn tone="primary" size="lg" onClick={() => nav(`/kid/${kid.id}`, { replace: true, state: { pick: true } })}>
          <Icon.Book size={20} /> {t('celebrate.again')}
        </Btn>
      </div>
    </div>
  );
}

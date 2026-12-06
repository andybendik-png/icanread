import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../state/AppContext';
import { useLang } from '../i18n/useLang';
import { CssMascot } from '../components/ui';
import { Stage3D } from '../three/GLRoot';
import { Mascot, StageRig } from '../three/Mascot';
import { levelForXp } from '../domain/ledger';

export function ProfilePicker() {
  const { kids, profile, repo, setParentUnlocked } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [hovered, setHovered] = useState<string | null>(null);
  useLang(profile?.language);

  // Arriving at the picker always re-locks the parent zone (Netflix-style hand-off to a kid).
  useEffect(() => {
    void repo.lockParent();
    setParentUnlocked(false);
  }, [repo, setParentUnlocked]);

  return (
    <div className="screen picker">
      <h1 className="picker-title">{t('picker.title')}</h1>
      <div className="picker-grid">
        {kids.map((k, i) => (
          <motion.button
            key={k.id}
            className="profile-tile"
            initial={{ y: 30, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: i * 0.06, type: 'spring', stiffness: 260, damping: 20 }}
            whileHover={{ y: -6 }}
            whileTap={{ scale: 0.95, y: 2 }}
            onPointerEnter={() => setHovered(k.id)}
            onPointerLeave={() => setHovered(null)}
            onFocus={() => setHovered(k.id)}
            onBlur={() => setHovered(null)}
            onClick={() => nav(`/kid/${k.id}`)}
            style={{ ['--tile' as string]: k.avatar_config.color }}
          >
            <Stage3D className="tile-stage" fallback={<CssMascot avatar={k.avatar_config} mood={hovered === k.id ? 'happy' : 'idle'} />}>
              <StageRig z={4.4} />
              <Mascot avatar={k.avatar_config} hovered={hovered === k.id} mood={hovered === k.id ? 'happy' : 'idle'} seed={i} />
            </Stage3D>
            <span className="tile-name">{k.name}</span>
            <span className="tile-sub">{t(`levels.${levelForXp(k.xp)}`)}</span>
          </motion.button>
        ))}
        <motion.button className="profile-tile tile-parent" whileHover={{ y: -6 }} whileTap={{ scale: 0.95 }} onClick={() => nav('/parent')}>
          <div className="tile-icon">🔒</div>
          <span className="tile-name">{t('picker.parent')}</span>
          <span className="tile-sub">PIN</span>
        </motion.button>
        <motion.button className="profile-tile tile-add" whileHover={{ y: -6 }} whileTap={{ scale: 0.95 }} onClick={() => nav('/parent/kids/new')}>
          <div className="tile-icon">＋</div>
          <span className="tile-name">{t('picker.addKid')}</span>
        </motion.button>
      </div>
    </div>
  );
}

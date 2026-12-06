import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../state/AppContext';
import { useLang } from '../i18n/useLang';
import { Btn, CssTome, Modal } from '../components/ui';
import { useInstall } from '../pwa';
import { Icon } from '../components/icons';
import { Stage3D } from '../three/GLRoot';
import { Tome, TomeRig } from '../three/Tome';
import { levelForXp } from '../domain/ledger';
import { useDocumentTheme } from '../theme/palette';

export function ProfilePicker() {
  const { kids, profile, repo, setParentUnlocked } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [hovered, setHovered] = useState<string | null>(null);
  const inst = useInstall();
  const [iosHelp, setIosHelp] = useState(false);
  useLang(profile?.language);
  useDocumentTheme(undefined);

  // Arriving at the picker always re-locks the parent zone (Netflix-style hand-off to a kid).
  useEffect(() => {
    void repo.lockParent();
    setParentUnlocked(false);
  }, [repo, setParentUnlocked]);

  return (
    <div className="screen picker">
      <header className="picker-head">
        <h1 className="picker-title">{t('picker.title')}</h1>
        <p className="muted">{t('picker.subtitle')}</p>
        {inst.kind && (
          <button className="chip chip-btn install-chip" onClick={() => (inst.kind === 'ios' ? setIosHelp(true) : void inst.install())}>
            <Icon.Plus size={16} /> {t('pwa.install')}
          </button>
        )}
      </header>
      <div className="picker-grid">
        {kids.map((k, i) => {
          const level = levelForXp(k.xp);
          const on = hovered === k.id;
          return (
            <motion.button
              key={k.id}
              className="profile-tile"
              data-kid-theme={k.theme}
              initial={{ y: 30, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              transition={{ delay: i * 0.06, type: 'spring', stiffness: 260, damping: 20 }}
              whileHover={{ y: -6 }}
              whileTap={{ scale: 0.96, y: 2 }}
              onPointerEnter={() => setHovered(k.id)}
              onPointerLeave={() => setHovered(null)}
              onFocus={() => setHovered(k.id)}
              onBlur={() => setHovered(null)}
              onClick={() => nav(`/kid/${k.id}`)}
            >
              <Stage3D className="tile-stage" fallback={<CssTome mode={on ? 'celebrate' : 'idle'} size={120} />}>
                <TomeRig theme={k.theme} z={5.2} />
                <Tome theme={k.theme} level={level} hovered={on} seed={i} />
              </Stage3D>
              <span className="tile-name">{k.name}</span>
              <span className="tile-rank">
                <Icon.Shield size={14} /> {t('kid.levelShort', { level })} · {t(`levels.${level}`)}
              </span>
              <span className="tile-meta">
                <span>
                  <Icon.Flame size={14} /> {k.current_streak}
                </span>
                <span>{t(`themes.${k.theme}.name`)}</span>
              </span>
            </motion.button>
          );
        })}
        <motion.button className="profile-tile tile-parent" whileHover={{ y: -6 }} whileTap={{ scale: 0.96 }} onClick={() => nav('/parent')}>
          <div className="tile-glyph">
            <Icon.Lock size={40} />
          </div>
          <span className="tile-name">{t('picker.parent')}</span>
          <span className="tile-rank">{t('picker.parentSub')}</span>
        </motion.button>
        <motion.button className="profile-tile tile-add" whileHover={{ y: -6 }} whileTap={{ scale: 0.96 }} onClick={() => nav('/parent/kids/new')}>
          <div className="tile-glyph">
            <Icon.Plus size={40} />
          </div>
          <span className="tile-name">{t('picker.addKid')}</span>
        </motion.button>
      </div>
      <Modal open={iosHelp} onClose={() => setIosHelp(false)} title={t('pwa.iosTitle')}>
        <p className="center-text">{t('pwa.iosHint')}</p>
        <Btn tone="primary" block onClick={() => setIosHelp(false)}>
          {t('pwa.gotIt')}
        </Btn>
      </Modal>
    </div>
  );
}

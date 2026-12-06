import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../state/AppContext';
import { Btn, CssTome, LangToggle, Modal, ThemePicker } from '../../components/ui';
import { Icon } from '../../components/icons';
import { Stage3D } from '../../three/GLRoot';
import { Tome, TomeRig } from '../../three/Tome';
import { PALETTES } from '../../theme/palette';
import { levelForXp } from '../../domain/ledger';
import { KID_THEMES, type KidTheme, type Lang } from '../../domain/types';

export function KidsAdmin() {
  const { kids } = useApp();
  const { t } = useTranslation();
  return (
    <div className="stack">
      <div className="kid-admin-grid">
        {kids.map((k) => (
          <Link key={k.id} to={`/parent/kids/${k.id}`} className="card kid-admin" data-kid-theme={k.theme}>
            <span className="kid-admin-badge">
              <Icon.Book size={30} />
            </span>
            <div>
              <strong>{k.name}</strong>
              <div className="muted small meta-line">
                <span className="lang-code">{k.language.toUpperCase()}</span>
                <span>
                  <Icon.Target size={14} /> {k.daily_goal_minutes} {t('common.min')}
                </span>
                <span>
                  <Icon.Shield size={14} /> {t('kid.levelShort', { level: levelForXp(k.xp) })}
                </span>
                <span>
                  <Icon.Flame size={14} /> {k.current_streak}
                </span>
                <span>{t(`themes.${k.theme}.name`)}</span>
              </div>
            </div>
            <span className="chev">
              <Icon.ChevronRight size={20} />
            </span>
          </Link>
        ))}
      </div>
      <Link to="/parent/kids/new">
        <Btn tone="secondary" block>
          <Icon.Plus size={18} /> {t('kidsAdmin.add')}
        </Btn>
      </Link>
    </div>
  );
}

export function KidEditor() {
  const { kidId } = useParams();
  const { kids, repo, toast, profile } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const existing = kids.find((k) => k.id === kidId);
  const [name, setName] = useState(existing?.name ?? '');
  const [theme, setTheme] = useState<KidTheme>(existing?.theme ?? KID_THEMES[kids.length % KID_THEMES.length]);
  const [goal, setGoal] = useState(existing?.daily_goal_minutes ?? 15);
  const [lang, setLang] = useState<Lang>(existing?.language ?? profile?.language ?? 'en');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      const pal = PALETTES[theme];
      await repo.saveKid({
        id: existing?.id,
        name: name.trim().slice(0, 40),
        avatar_config: { ...(existing?.avatar_config ?? { shape: 'blob' }), color: pal.primary, accent: pal.secondary },
        theme,
        daily_goal_minutes: goal,
        language: lang,
      });
      toast(t('toast.kidSaved'));
      nav(existing ? '/parent/kids' : '/profiles');
    } catch {
      toast(t('common.error'), 'bad');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="card kid-editor" onSubmit={submit}>
      <h2>{existing ? t('kidsAdmin.edit') : t('kidsAdmin.add')}</h2>
      <div className="editor-stage-wrap" data-kid-theme={theme}>
        <Stage3D className="editor-stage" fallback={<CssTome mode="celebrate" size={150} />}>
          <TomeRig theme={theme} z={5} />
          <Tome theme={theme} level={existing ? levelForXp(existing.xp) : 1} hovered />
        </Stage3D>
      </div>
      <label className="field">
        <span>{t('kidsAdmin.name')}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoFocus />
      </label>
      <div className="field">
        <span>{t('kidsAdmin.theme')}</span>
        <ThemePicker value={theme} onChange={setTheme} />
        <small className="muted">{t('kidsAdmin.themeHint')}</small>
      </div>
      <label className="field">
        <span>
          {t('kidsAdmin.goal')}: <strong>{goal}</strong>
        </span>
        <input type="range" min={5} max={90} step={5} value={goal} onChange={(e) => setGoal(Number(e.target.value))} />
      </label>
      <div className="field">
        <span>{t('kidsAdmin.language')}</span>
        <LangToggle value={lang} onChange={setLang} />
        <small className="muted">{t('kidsAdmin.languageHint')}</small>
      </div>
      <Btn type="submit" tone="primary" size="lg" block disabled={busy || !name.trim()}>
        {t('common.save')}
      </Btn>
      {existing && (
        <button type="button" className="link danger" onClick={() => setConfirmDelete(true)}>
          <Icon.Trash size={16} /> {t('kidsAdmin.deleteKid')}
        </button>
      )}
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={t('common.confirmDelete')}>
        <div className="row stretch">
          <Btn tone="glass" onClick={() => setConfirmDelete(false)}>
            {t('common.cancel')}
          </Btn>
          <Btn
            tone="danger"
            onClick={async () => {
              await repo.deleteKid(existing!.id);
              nav('/parent/kids');
            }}
          >
            {t('common.delete')}
          </Btn>
        </div>
      </Modal>
    </form>
  );
}

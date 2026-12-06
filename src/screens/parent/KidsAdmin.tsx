import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../state/AppContext';
import { AVATAR_COLORS, Btn, CssMascot, LangToggle, Modal } from '../../components/ui';
import { Stage3D } from '../../three/GLRoot';
import { Mascot, StageRig } from '../../three/Mascot';
import { levelForXp } from '../../domain/ledger';
import type { AvatarConfig, Lang } from '../../domain/types';

export function KidsAdmin() {
  const { kids } = useApp();
  const { t } = useTranslation();
  return (
    <div className="stack">
      <div className="kid-admin-grid">
        {kids.map((k) => (
          <Link key={k.id} to={`/parent/kids/${k.id}`} className="card kid-admin" style={{ ['--tile' as string]: k.avatar_config.color }}>
            <CssMascot avatar={k.avatar_config} size={64} />
            <div>
              <strong>{k.name}</strong>
              <div className="muted small">
                {k.language === 'da' ? '🇩🇰' : '🇬🇧'} · 🎯 {k.daily_goal_minutes} {t('common.min')} · Lv {levelForXp(k.xp)} · 🔥 {k.current_streak}
              </div>
            </div>
            <span className="chev">›</span>
          </Link>
        ))}
      </div>
      <Link to="/parent/kids/new">
        <Btn tone="blue" block>
          ＋ {t('kidsAdmin.add')}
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
  const [avatar, setAvatar] = useState<AvatarConfig>(existing?.avatar_config ?? { ...AVATAR_COLORS[kids.length % AVATAR_COLORS.length], shape: 'blob' });
  const [goal, setGoal] = useState(existing?.daily_goal_minutes ?? 15);
  const [lang, setLang] = useState<Lang>(existing?.language ?? profile?.language ?? 'en');
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    try {
      await repo.saveKid({ id: existing?.id, name: name.trim().slice(0, 40), avatar_config: avatar, daily_goal_minutes: goal, language: lang });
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
      <Stage3D className="editor-stage" fallback={<CssMascot avatar={avatar} mood="happy" size={150} />}>
        <StageRig z={4.4} />
        <Mascot avatar={avatar} mood="happy" />
      </Stage3D>
      <label className="field">
        <span>{t('kidsAdmin.name')}</span>
        <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={40} autoFocus />
      </label>
      <div className="field">
        <span>{t('kidsAdmin.color')}</span>
        <div className="swatches">
          {AVATAR_COLORS.map((c) => (
            <button
              type="button"
              key={c.color}
              className={`swatch ${avatar.color === c.color ? 'on' : ''}`}
              style={{ background: c.color }}
              onClick={() => setAvatar({ ...avatar, ...c })}
              aria-label={c.color}
            />
          ))}
        </div>
      </div>
      <div className="field">
        <span>{t('kidsAdmin.shape')}</span>
        <div className="seg">
          {(['blob', 'owl', 'bear'] as const).map((s) => (
            <button type="button" key={s} className={`seg-opt ${avatar.shape === s ? 'on' : ''}`} onClick={() => setAvatar({ ...avatar, shape: s })}>
              {t(`kidsAdmin.shapes.${s}`)}
            </button>
          ))}
        </div>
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
      <Btn type="submit" size="lg" block disabled={busy || !name.trim()}>
        {t('common.save')}
      </Btn>
      {existing && (
        <button type="button" className="link danger" onClick={() => setConfirmDelete(true)}>
          🗑 {t('kidsAdmin.deleteKid')}
        </button>
      )}
      <Modal open={confirmDelete} onClose={() => setConfirmDelete(false)} title={t('common.confirmDelete')}>
        <div className="row stretch">
          <Btn tone="white" onClick={() => setConfirmDelete(false)}>
            {t('common.cancel')}
          </Btn>
          <Btn
            tone="red"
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

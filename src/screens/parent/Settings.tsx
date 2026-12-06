import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../state/AppContext';
import { Btn, Card, LangToggle, Modal, PinPad } from '../../components/ui';
import { Icon } from '../../components/icons';
import { setLanguage } from '../../i18n';
import type { ApprovalMode } from '../../domain/types';

const RETENTION = [null, 7, 30, 90];

export function Settings() {
  const { repo, profile, toast, user } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  const [pinStep, setPinStep] = useState<null | 'current' | 'new'>(null);
  const [currentPin, setCurrentPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  if (!profile) return null;

  const update = async (patch: Parameters<typeof repo.updateProfile>[0]) => {
    try {
      await repo.updateProfile(patch);
    } catch {
      toast(t('common.error'), 'bad');
    }
  };

  return (
    <div className="stack settings">
      <Card>
        <h3>{t('settings.language')}</h3>
        <LangToggle
          value={profile.language}
          onChange={(l) => {
            setLanguage(l);
            void update({ language: l });
          }}
        />
      </Card>

      <Card>
        <h3>{t('settings.approval')}</h3>
        {(['provisional', 'strict'] as ApprovalMode[]).map((m) => (
          <label key={m} className={`radio-card ${profile.approval_mode === m ? 'on' : ''}`}>
            <input type="radio" name="approval" checked={profile.approval_mode === m} onChange={() => void update({ approval_mode: m })} />
            <div>
              <strong>{t(`settings.${m}`)}</strong>
              <p className="muted small">{t(`settings.${m}Hint`)}</p>
            </div>
          </label>
        ))}
      </Card>

      <Card>
        <h3>{t('settings.retention')}</h3>
        <p className="muted small">{t('settings.retentionHint')}</p>
        <div className="seg wrap">
          {RETENTION.map((d) => (
            <button key={String(d)} className={`seg-opt ${profile.audio_retention_days === d ? 'on' : ''}`} onClick={() => void update({ audio_retention_days: d })}>
              {d === null ? t('settings.keepForever') : t('settings.days', { count: d })}
            </button>
          ))}
        </div>
        {profile.audio_retention_days && (
          <Btn
            size="sm"
            tone="glass"
            onClick={async () => {
              const n = await repo.pruneOldAudio();
              toast(t('settings.pruned', { count: n }), 'info');
            }}
          >
            <Icon.Broom size={16} /> {t('settings.pruneNow')}
          </Btn>
        )}
      </Card>

      <Card>
        <h3>{t('settings.account')}</h3>
        <p className="muted">{user?.email}</p>
        <div className="row">
          <Btn tone="glass" onClick={() => setPinStep('current')}>
            <Icon.Key size={16} /> {t('settings.changePin')}
          </Btn>
          <Btn
            tone="danger"
            onClick={async () => {
              await repo.signOut();
              nav('/auth');
            }}
          >
            {t('auth.logout')}
          </Btn>
        </div>
      </Card>

      <Modal open={!!pinStep} onClose={() => setPinStep(null)}>
        {pinStep === 'current' && (
          <PinPad
            title={t('settings.currentPin')}
            error={pinError}
            onComplete={(p) => {
              setCurrentPin(p);
              setPinError(null);
              setPinStep('new');
            }}
          />
        )}
        {pinStep === 'new' && (
          <PinPad
            title={t('settings.newPin')}
            error={pinError}
            onComplete={async (p) => {
              try {
                await repo.setPin(p, currentPin);
                toast(t('settings.pinChanged'));
                setPinStep(null);
              } catch {
                setPinError(t('pin.wrong'));
                setPinStep('current');
              }
            }}
          />
        )}
      </Modal>
    </div>
  );
}

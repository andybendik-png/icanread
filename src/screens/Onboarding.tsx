import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AnimatePresence, motion } from 'framer-motion';
import { useApp } from '../state/AppContext';
import { Btn, LangToggle, PinPad } from '../components/ui';
import { setLanguage } from '../i18n';
import type { Lang } from '../domain/types';

export function Onboarding() {
  const { repo, profile, reload, setParentUnlocked } = useApp();
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const [step, setStep] = useState<'lang' | 'pin' | 'confirm'>('lang');
  const [first, setFirst] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Only bounce users who arrive with a PIN already set — not the moment we set it here.
  const [hadPin] = useState(() => !!profile?.pin_hash);

  if (hadPin) return <Navigate to="/profiles" replace />;

  async function chooseLang(l: Lang) {
    setLanguage(l);
    await repo.updateProfile({ language: l });
  }

  return (
    <div className="screen center">
      <div className="card onboarding-card">
        <div className="steps">
          {['lang', 'pin', 'confirm'].map((s, i) => (
            <span key={s} className={`step ${['lang', 'pin', 'confirm'].indexOf(step) >= i ? 'on' : ''}`} />
          ))}
        </div>
        <AnimatePresence mode="wait">
          <motion.div key={step} initial={{ x: 40, opacity: 0 }} animate={{ x: 0, opacity: 1 }} exit={{ x: -40, opacity: 0 }}>
            {step === 'lang' && (
              <>
                <h1>{t('onboarding.title')}</h1>
                <p className="muted">{t('onboarding.chooseLanguage')}</p>
                <LangToggle value={i18n.language as Lang} onChange={(l) => void chooseLang(l)} />
                <Btn tone="primary" block size="lg" onClick={() => void chooseLang(i18n.language as Lang).then(() => setStep('pin'))}>
                  {t('common.continue')}
                </Btn>
              </>
            )}
            {step === 'pin' && (
              <>
                <PinPad
                  title={t('onboarding.setPin')}
                  subtitle={t('onboarding.pinHint')}
                  error={error}
                  onComplete={(p) => {
                    setFirst(p);
                    setError(null);
                    setStep('confirm');
                  }}
                />
              </>
            )}
            {step === 'confirm' && (
              <PinPad
                title={t('onboarding.confirmPin')}
                error={error}
                busy={busy}
                onComplete={async (p) => {
                  if (p !== first) {
                    setError(t('onboarding.pinMismatch'));
                    setStep('pin');
                    return;
                  }
                  setBusy(true);
                  try {
                    await repo.setPin(p);
                    setParentUnlocked(true);
                    await reload();
                    nav('/parent/kids/new', { replace: true });
                  } catch {
                    setError(t('common.error'));
                  } finally {
                    setBusy(false);
                  }
                }}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}

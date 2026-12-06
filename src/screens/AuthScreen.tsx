import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { motion } from 'framer-motion';
import { useApp } from '../state/AppContext';
import { Btn, CssMascot, LangToggle } from '../components/ui';
import { Stage3D } from '../three/GLRoot';
import { Mascot, StageRig } from '../three/Mascot';
import { FloatingStuff } from '../three/Effects';
import { setLanguage } from '../i18n';
import type { AvatarConfig, Lang } from '../domain/types';

const HERO: AvatarConfig = { color: '#58cc02', accent: '#d7ffb8', shape: 'owl' };

export function AuthScreen() {
  const { repo, user, ready } = useApp();
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (ready && user) return <Navigate to="/profiles" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === 'signup') {
        await repo.signUp(email, password);
        // Persist chosen language on the new profile right away.
        await repo.updateProfile({ language: i18n.language as Lang }).catch(() => undefined);
        nav('/onboarding');
      } else {
        await repo.signIn(email, password);
        nav('/profiles');
      }
    } catch (err) {
      const code = (err as Error).message;
      setError(t(`auth.errors.${code}`, { defaultValue: code }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="screen auth">
      <div className="auth-hero">
        <Stage3D className="auth-stage" fallback={<CssMascot avatar={HERO} mood="happy" size={160} />}>
          <StageRig z={5.5} />
          <Mascot avatar={HERO} mood="happy" />
          <FloatingStuff count={16} radius={2.4} />
        </Stage3D>
        <motion.h1 className="brand" initial={{ y: 20, opacity: 0 }} animate={{ y: 0, opacity: 1 }}>
          LæseHelt <span>· ReadQuest</span>
        </motion.h1>
        <p className="tagline">{t('app.tagline')}</p>
      </div>
      <form className="card auth-card" onSubmit={submit}>
        <LangToggle value={i18n.language as Lang} onChange={setLanguage} />
        <h2>{mode === 'signup' ? t('auth.signup') : t('auth.login')}</h2>
        <label className="field">
          <span>{t('auth.email')}</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>{t('auth.password')}</span>
          <input
            type="password"
            required
            minLength={8}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <Btn type="submit" block size="lg" disabled={busy}>
          {mode === 'signup' ? t('auth.signup') : t('auth.login')}
        </Btn>
        <p className="muted center-text">
          {mode === 'signup' ? t('auth.haveAccount') : t('auth.noAccount')}{' '}
          <button type="button" className="link" onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}>
            {mode === 'signup' ? t('auth.login') : t('auth.signup')}
          </button>
        </p>
      </form>
    </div>
  );
}

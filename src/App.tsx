import { lazy, Suspense, useState, type ReactNode } from 'react';
import { BrowserRouter, Link, Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from './state/AppContext';
import { useLang } from './i18n/useLang';
import { GLRoot } from './three/GLRoot';
import { DevFooter, PinPad, Toasts } from './components/ui';
import { Icon } from './components/icons';
import { AuthScreen } from './screens/AuthScreen';
import { Onboarding } from './screens/Onboarding';
import { ProfilePicker } from './screens/ProfilePicker';
import { KidDashboard } from './screens/kid/KidDashboard';
import { RecordStudio } from './screens/kid/RecordStudio';
import { Celebrate } from './screens/kid/Celebrate';
import { ParentLayout } from './screens/parent/ParentLayout';
import { ReviewQueue } from './screens/parent/ReviewQueue';
import { KidsAdmin, KidEditor } from './screens/parent/KidsAdmin';
import { RewardsAdmin } from './screens/parent/RewardsAdmin';
import { Settings } from './screens/parent/Settings';
import { Outbox } from './screens/parent/Outbox';

const ReviewPlayer = lazy(() => import('./screens/parent/ReviewPlayer'));

function Splash() {
  return (
    <div className="splash">
      <div className="splash-book">
        <Icon.Book size={56} />
      </div>
    </div>
  );
}

function RequireAuth() {
  const { ready, user, profile } = useApp();
  const loc = useLocation();
  if (!ready) return <Splash />;
  if (!user) return <Navigate to="/auth" replace state={{ from: loc.pathname }} />;
  if (!profile) return <Splash />;
  if (!profile.pin_hash && loc.pathname !== '/onboarding') return <Navigate to="/onboarding" replace />;
  return <Outlet />;
}

/** Everything under /parent requires a fresh PIN unlock (server-side window in Supabase mode). */
export function ParentGate({ children }: { children: ReactNode }) {
  const { repo, parentUnlocked, setParentUnlocked, profile } = useApp();
  const { t } = useTranslation();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useLang(profile?.language);
  if (parentUnlocked) return <>{children}</>;
  return (
    <div className="screen center">
      <div className="card pin-card">
        <PinPad
          title={t('pin.title')}
          subtitle={t('pin.subtitle')}
          error={error}
          busy={busy}
          onComplete={async (pin) => {
            setError(null);
            setBusy(true);
            try {
              const ok = await repo.unlockParent(pin);
              if (ok) setParentUnlocked(true);
              else setError(t('pin.wrong'));
            } catch (e) {
              setError((e as Error).message === 'too_many_attempts' ? t('pin.tooMany') : t('common.error'));
            } finally {
              setBusy(false);
            }
          }}
        />
        <p className="muted small">{t('pin.forKids')}</p>
        <Link className="link" to="/profiles">
          <Icon.ArrowLeft size={16} /> {t('common.back')}
        </Link>
      </div>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, '')}>
      <GLRoot />
      <Toasts />
      <Suspense fallback={<Splash />}>
        <Routes>
          <Route path="/auth" element={<AuthScreen />} />
          <Route element={<RequireAuth />}>
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/profiles" element={<ProfilePicker />} />
            <Route path="/kid/:kidId" element={<KidDashboard />} />
            <Route path="/kid/:kidId/record" element={<RecordStudio />} />
            <Route path="/kid/:kidId/celebrate/:sessionId" element={<Celebrate />} />
            <Route
              path="/parent"
              element={
                <ParentGate>
                  <ParentLayout />
                </ParentGate>
              }
            >
              <Route index element={<ReviewQueue />} />
              <Route path="review/:sessionId" element={<ReviewPlayer />} />
              <Route path="kids" element={<KidsAdmin />} />
              <Route path="kids/new" element={<KidEditor />} />
              <Route path="kids/:kidId" element={<KidEditor />} />
              <Route path="rewards" element={<RewardsAdmin />} />
              <Route path="settings" element={<Settings />} />
              <Route path="outbox" element={<Outbox />} />
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/profiles" replace />} />
        </Routes>
      </Suspense>
      <DevFooter />
    </BrowserRouter>
  );
}

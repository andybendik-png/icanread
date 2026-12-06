import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { AuthUser, DataRepository } from '../data/repository';
import type { Kid, ParentProfile } from '../domain/types';
import { SyncQueue } from '../audio/syncQueue';
import { requestPersistentStorage } from '../data/idb';

export interface Toast {
  id: number;
  text: string;
  tone: 'good' | 'info' | 'bad';
}

interface AppState {
  repo: DataRepository;
  queue: SyncQueue;
  user: AuthUser | null;
  profile: ParentProfile | null;
  kids: Kid[];
  ready: boolean;
  /** Increments on every data change anywhere — hooks depend on it to recompute. */
  version: number;
  parentUnlocked: boolean;
  reload: () => Promise<void>;
  setParentUnlocked: (v: boolean) => void;
  toast: (text: string, tone?: Toast['tone']) => void;
  toasts: Toast[];
}

const Ctx = createContext<AppState | null>(null);

export function AppProvider({ repo, children }: { repo: DataRepository; children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<ParentProfile | null>(null);
  const [kids, setKids] = useState<Kid[]>([]);
  const [ready, setReady] = useState(false);
  const [version, setVersion] = useState(0);
  const [parentUnlocked, setUnlockedState] = useState(repo.isParentUnlocked());
  const [toasts, setToasts] = useState<Toast[]>([]);
  const queueRef = useRef<SyncQueue | null>(null);
  queueRef.current ??= new SyncQueue(repo);
  const toastId = useRef(0);

  const reload = useCallback(async () => {
    const u = await repo.getUser();
    setUser(u);
    if (u) {
      const [p, k] = await Promise.all([repo.getProfile(), repo.listKids()]);
      setProfile(p);
      setKids(k);
    } else {
      setProfile(null);
      setKids([]);
    }
    setVersion((v) => v + 1);
    setReady(true);
  }, [repo]);

  useEffect(() => {
    void reload();
    void requestPersistentStorage();
    const offAuth = repo.onAuthChange(() => {
      setUnlockedState(repo.isParentUnlocked());
      void reload();
      void queueRef.current?.process();
    });
    const offChange = repo.onChange(() => void reload());
    const offQueue = queueRef.current!.subscribe(() => setVersion((v) => v + 1));
    // Parent unlock window expires silently → re-check every 15 s.
    const t = setInterval(() => setUnlockedState(repo.isParentUnlocked()), 15_000);
    return () => {
      offAuth();
      offChange();
      offQueue();
      clearInterval(t);
    };
  }, [repo, reload]);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'good') => {
    const id = ++toastId.current;
    setToasts((ts) => [...ts, { id, text, tone }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 3200);
  }, []);

  const value = useMemo<AppState>(
    () => ({
      repo,
      queue: queueRef.current!,
      user,
      profile,
      kids,
      ready,
      version,
      parentUnlocked,
      reload,
      setParentUnlocked: setUnlockedState,
      toast,
      toasts,
    }),
    [repo, user, profile, kids, ready, version, parentUnlocked, reload, toast, toasts],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

export function useOnline(): boolean {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener('online', cb);
      window.addEventListener('offline', cb);
      return () => {
        window.removeEventListener('online', cb);
        window.removeEventListener('offline', cb);
      };
    },
    () => navigator.onLine,
  );
}

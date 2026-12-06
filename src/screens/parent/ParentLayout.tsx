import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../state/AppContext';
import { useLang } from '../../i18n/useLang';
import { Btn } from '../../components/ui';
import { Icon } from '../../components/icons';
import type { ReadingSession } from '../../domain/types';

export function ParentLayout() {
  const { repo, profile, setParentUnlocked, toast } = useApp();
  const { t } = useTranslation();
  const nav = useNavigate();
  useLang(profile?.language);

  // Opportunistic storage-saver pruning whenever a parent opens the zone.
  useEffect(() => {
    void repo.pruneOldAudio().catch(() => undefined);
  }, [repo]);

  const tabs: (readonly [string, string, ReactNode])[] = [
    ['/parent', t('parent.tabs.review'), <Icon.Headphones size={18} />],
    ['/parent/kids', t('parent.tabs.kids'), <Icon.Users size={18} />],
    ['/parent/rewards', t('parent.tabs.rewards'), <Icon.Chest size={18} />],
    ['/parent/settings', t('parent.tabs.settings'), <Icon.Gear size={18} />],
    ...(repo.mode === 'local' ? [['/parent/outbox', t('parent.tabs.outbox'), <Icon.Mail size={18} />] as const] : []),
  ];

  return (
    <div className="screen parent">
      <header className="parent-top">
        <h1>
          <Icon.Unlock size={24} /> {t('parent.title')}
        </h1>
        <div className="row">
          <Btn
            tone="glass"
            size="sm"
            onClick={async () => {
              await repo.lockParent();
              setParentUnlocked(false);
              toast(t('toast.locked'), 'info');
              nav('/profiles');
            }}
          >
            <Icon.Lock size={16} /> {t('parent.lock')}
          </Btn>
        </div>
      </header>
      <nav className="tabs" aria-label="parent">
        {tabs.map(([to, label, icon]) => (
          <NavLink key={to as string} to={to} end={to === '/parent'} className={({ isActive }) => `tab ${isActive ? 'on' : ''}`}>
            <span aria-hidden>{icon}</span> {label}
          </NavLink>
        ))}
      </nav>
      <main className="parent-main">
        <Outlet />
      </main>
    </div>
  );
}

/** All sessions for the parent: backend rows + recordings still in this device's upload queue. */
export function useAllSessions(): ReadingSession[] | null {
  const { repo, queue, version } = useApp();
  const [list, setList] = useState<ReadingSession[] | null>(null);
  useEffect(() => {
    let alive = true;
    void repo.listSessions().then((rows) => {
      if (!alive) return;
      const known = new Set(rows.map((r) => r.id));
      setList([...queue.pending().filter((p) => !known.has(p.id)), ...rows]);
    });
    return () => {
      alive = false;
    };
  }, [repo, queue, version]);
  return list;
}

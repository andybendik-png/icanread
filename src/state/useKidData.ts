import { useEffect, useMemo, useState } from 'react';
import { useApp } from './AppContext';
import { computeKidStats, computeRewardProgress, type KidStats, type RewardProgress } from '../domain/ledger';
import type { Book, Kid, ReadingSession, Reward } from '../domain/types';

export interface KidData {
  kid: Kid | undefined;
  sessions: ReadingSession[];
  books: Book[];
  rewards: (Reward & { progress: RewardProgress })[];
  stats: KidStats | null;
  loading: boolean;
}

/**
 * Loads a kid's raw ledger (backend rows + recordings still in the device outbox) and derives
 * every number from it via the pure ledger functions. Re-runs on any data change.
 */
export function useKidData(kidId: string | undefined): KidData {
  const { repo, queue, kids, profile, version } = useApp();
  const [raw, setRaw] = useState<{ sessions: ReadingSession[]; books: Book[]; rewards: Reward[] } | null>(null);
  const kid = kids.find((k) => k.id === kidId);

  useEffect(() => {
    if (!kidId) return;
    let alive = true;
    void Promise.all([repo.listSessions(kidId), repo.listBooks(kidId), repo.listRewards(kidId)])
      .then(([sessions, books, rewards]) => alive && setRaw({ sessions, books, rewards }))
      .catch(() => alive && setRaw({ sessions: [], books: [], rewards: [] }));
    return () => {
      alive = false;
    };
  }, [repo, kidId, version]);

  return useMemo(() => {
    if (!kid || !raw || !profile) return { kid, sessions: [], books: [], rewards: [], stats: null, loading: true };
    const known = new Set(raw.sessions.map((s) => s.id));
    const sessions = [...queue.pending().filter((s) => s.kid_id === kid.id && !known.has(s.id)), ...raw.sessions];
    const stats = computeKidStats({ kid, sessions, books: raw.books, mode: profile.approval_mode });
    const rewards = raw.rewards.map((r) => ({ ...r, progress: computeRewardProgress(r, sessions, raw.books) }));
    return { kid, sessions, books: raw.books, rewards, stats, loading: false };
    // version included so queue.pending() is re-read after queue updates
  }, [kid, raw, profile, queue, version]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Keep the cached stat columns on `kids` in sync with the ledger (cache only, never read for display). */
export function useStatsCache(kid: Kid | undefined, stats: KidStats | null) {
  const { repo } = useApp();
  useEffect(() => {
    if (!kid || !stats) return;
    void repo.cacheKidStats(kid.id, { xp: stats.xp, level: stats.level, current_streak: stats.streak.current, longest_streak: stats.streak.longest }).catch(() => undefined);
  }, [repo, kid, stats]);
}

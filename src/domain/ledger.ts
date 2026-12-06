/**
 * Deterministic progress ledger.
 *
 * Nothing in the app ever increments XP, streaks or reward progress. Every number a kid sees
 * is recomputed from scratch from the raw ledger (sessions + books + rewards) by the pure
 * functions in this file. Change one reviewed session → recompute → identical, drift-free result,
 * no matter how many times or in what order edits happen.
 */
import type { ApprovalMode, Book, Kid, ReadingSession, Reward, RewardStatus } from './types';
import { addDays, dayKey } from '../lib/date';

export const XP_RULES = {
  perMinute: 10,
  perFinishedBook: 50,
  perBonusStar: 10,
  /** Each goal-met day adds min(streakLength, cap) * step bonus XP. */
  streakStep: 5,
  streakCap: 7,
  /** A streak freeze is earned on every 7th consecutive day, max held at once. */
  freezeEvery: 7,
  maxFreezes: 2,
} as const;

export const MAX_LEVEL = 20;

/** Total XP required to reach `level` (level 1 = 0 XP, level 20 = 22,800 XP ≈ 3-4 months of 20 min/day). */
export function levelThreshold(level: number): number {
  const l = Math.min(Math.max(1, level), MAX_LEVEL);
  return 60 * (l - 1) * l;
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= levelThreshold(level + 1)) level++;
  return level;
}

export function isReviewed(s: ReadingSession): boolean {
  return s.review_status === 'approved' || s.review_status === 'adjusted';
}

/** Minutes that currently count for a session. Provisional mode credits auto-detected speech until reviewed. */
export function creditedMinutes(s: ReadingSession, mode: ApprovalMode): number {
  if (isReviewed(s)) return Math.max(0, s.credited_minutes);
  return mode === 'provisional' ? Math.floor(s.active_speech_seconds / 60) : 0;
}

export function sessionXp(s: ReadingSession, mode: ApprovalMode): number {
  const stars = isReviewed(s) ? s.bonus_stars : 0;
  return creditedMinutes(s, mode) * XP_RULES.perMinute + stars * XP_RULES.perBonusStar;
}

export interface StreakResult {
  current: number;
  longest: number;
  freezesAvailable: number;
  frozenDays: string[];
  bonusXp: number;
  /** Day keys on which the goal was met. */
  metDays: string[];
}

/**
 * Walk every calendar day from the first reading day to `today`.
 * - Goal met → streak +1, bonus XP, maybe earn a freeze.
 * - Goal missed on a past day → spend a freeze if one is held (streak kept), else reset to 0.
 * - Today not met yet → nothing happens (the day isn't over).
 */
export function computeStreak(dailyTotals: Map<string, number>, goalMinutes: number, today: string): StreakResult {
  const res: StreakResult = { current: 0, longest: 0, freezesAvailable: 0, frozenDays: [], bonusXp: 0, metDays: [] };
  const goal = Math.max(1, goalMinutes);
  const keys = [...dailyTotals.keys()].filter((k) => k <= today).sort();
  if (!keys.length) return res;

  let streak = 0;
  let freezes = 0;
  for (let day = keys[0]; day <= today; day = addDays(day, 1)) {
    const met = (dailyTotals.get(day) ?? 0) >= goal;
    if (met) {
      streak++;
      res.metDays.push(day);
      res.bonusXp += Math.min(streak, XP_RULES.streakCap) * XP_RULES.streakStep;
      if (streak % XP_RULES.freezeEvery === 0 && freezes < XP_RULES.maxFreezes) freezes++;
    } else if (day !== today) {
      if (streak > 0 && freezes > 0) {
        freezes--;
        res.frozenDays.push(day);
      } else {
        streak = 0;
      }
    }
    res.longest = Math.max(res.longest, streak);
  }
  res.current = streak;
  res.freezesAvailable = freezes;
  return res;
}

export function dailyTotals(sessions: ReadingSession[], minutesOf: (s: ReadingSession) => number): Map<string, number> {
  const map = new Map<string, number>();
  for (const s of sessions) {
    const k = dayKey(s.created_at);
    map.set(k, (map.get(k) ?? 0) + minutesOf(s));
  }
  return map;
}

export interface KidStats {
  xp: number;
  level: number;
  levelFloorXp: number;
  levelNextXp: number | null;
  levelProgress: number;
  todayMinutes: number;
  goalMinutes: number;
  goalMet: boolean;
  streak: StreakResult;
  totalCreditedMinutes: number;
  totalApprovedMinutes: number;
  booksFinished: number;
  pendingCount: number;
  sessionXp: Record<string, number>;
}

export function computeKidStats(input: {
  kid: Pick<Kid, 'id' | 'daily_goal_minutes'>;
  sessions: ReadingSession[];
  books: Book[];
  mode: ApprovalMode;
  today?: string;
}): KidStats {
  const today = input.today ?? dayKey(Date.now());
  const sessions = input.sessions.filter((s) => s.kid_id === input.kid.id);
  const books = input.books.filter((b) => b.kid_id === input.kid.id);
  const credit = (s: ReadingSession) => creditedMinutes(s, input.mode);

  const totals = dailyTotals(sessions, credit);
  const streak = computeStreak(totals, input.kid.daily_goal_minutes, today);

  const perSession: Record<string, number> = {};
  let minutesXp = 0;
  let totalCredited = 0;
  let totalApproved = 0;
  let pending = 0;
  for (const s of sessions) {
    perSession[s.id] = sessionXp(s, input.mode);
    minutesXp += perSession[s.id];
    totalCredited += credit(s);
    if (isReviewed(s)) totalApproved += s.credited_minutes;
    else pending++;
  }
  const booksFinished = books.filter((b) => b.status === 'finished').length;
  const xp = minutesXp + booksFinished * XP_RULES.perFinishedBook + streak.bonusXp;
  const level = levelForXp(xp);
  const floor = levelThreshold(level);
  const next = level < MAX_LEVEL ? levelThreshold(level + 1) : null;
  const todayMinutes = totals.get(today) ?? 0;

  return {
    xp,
    level,
    levelFloorXp: floor,
    levelNextXp: next,
    levelProgress: next === null ? 1 : (xp - floor) / (next - floor),
    todayMinutes,
    goalMinutes: input.kid.daily_goal_minutes,
    goalMet: todayMinutes >= input.kid.daily_goal_minutes,
    streak,
    totalCreditedMinutes: totalCredited,
    totalApprovedMinutes: totalApproved,
    booksFinished,
    pendingCount: pending,
    sessionXp: perSession,
  };
}

export interface RewardProgress {
  value: number;
  target: number;
  ratio: number;
  met: boolean;
  status: RewardStatus;
}

/**
 * Rewards count only parent-approved minutes and only progress made after the reward was created.
 * `active`/`unlocked` are derived (so a parent lowering minutes can re-lock a reward);
 * `claimed`/`fulfilled` are sticky states set by explicit actions.
 */
export function computeRewardProgress(
  reward: Reward,
  sessions: ReadingSession[],
  books: Book[],
  today: string = dayKey(Date.now()),
): RewardProgress {
  const since = reward.created_at;
  const sinceDay = dayKey(since);
  const mine = sessions.filter((s) => s.kid_id === reward.kid_id && isReviewed(s) && s.created_at >= since);
  let value = 0;
  if (reward.type === 'books') {
    value = books.filter((b) => b.kid_id === reward.kid_id && b.status === 'finished' && (b.finished_at ?? '') >= since).length;
  } else if (reward.type === 'minutes') {
    value = mine.reduce((sum, s) => sum + s.credited_minutes, 0);
  } else {
    const totals = dailyTotals(mine, (s) => s.credited_minutes);
    const min = Math.max(1, reward.min_daily_minutes ?? 1);
    let run = 0;
    for (let d = sinceDay; d <= today; d = addDays(d, 1)) {
      run = (totals.get(d) ?? 0) >= min ? run + 1 : 0;
      value = Math.max(value, run);
    }
  }
  const target = Math.max(1, reward.target_value);
  const met = value >= target;
  let status: RewardStatus = reward.status;
  if (status === 'active' || status === 'unlocked') status = met ? 'unlocked' : 'active';
  return { value, target, ratio: Math.min(1, value / target), met, status };
}

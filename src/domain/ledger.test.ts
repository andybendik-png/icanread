import { describe, expect, it } from 'vitest';
import { computeKidStats, computeRewardProgress, computeStreak, creditedMinutes, levelForXp, levelThreshold } from './ledger';
import type { Book, ReadingSession, Reward } from './types';

const kid = { id: 'k1', daily_goal_minutes: 10 };

function session(day: string, activeMin: number, extra: Partial<ReadingSession> = {}): ReadingSession {
  return {
    id: `${day}-${Math.random()}`,
    kid_id: 'k1',
    parent_id: 'p',
    book_id: null,
    book_title: 'B',
    audio_storage_path: null,
    audio_mime: null,
    recorded_seconds: activeMin * 60 + 120,
    active_speech_seconds: activeMin * 60,
    silence_segments: [],
    waveform: [],
    credited_minutes: 0,
    review_status: 'pending',
    parent_note: null,
    bonus_stars: 0,
    transcript: null,
    transcript_segments: null,
    word_count: null,
    xp_awarded: 0,
    created_at: `${day}T12:00:00`,
    reviewed_at: null,
    audio_pruned_at: null,
    ...extra,
  };
}

describe('levels', () => {
  it('has 20 increasing thresholds', () => {
    expect(levelThreshold(1)).toBe(0);
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(levelThreshold(5))).toBe(5);
    expect(levelForXp(levelThreshold(5) - 1)).toBe(4);
    expect(levelForXp(10_000_000)).toBe(20);
  });
});

describe('credited minutes', () => {
  it('provisional credits active speech, strict credits nothing until reviewed', () => {
    const s = session('2026-01-01', 12);
    expect(creditedMinutes(s, 'provisional')).toBe(12);
    expect(creditedMinutes(s, 'strict')).toBe(0);
    const r = { ...s, review_status: 'adjusted' as const, credited_minutes: 5 };
    expect(creditedMinutes(r, 'provisional')).toBe(5);
    expect(creditedMinutes(r, 'strict')).toBe(5);
  });
});

describe('streaks', () => {
  it('counts consecutive goal days and does not break on an unfinished today', () => {
    const totals = new Map([
      ['2026-01-01', 10],
      ['2026-01-02', 15],
      ['2026-01-03', 3],
    ]);
    const r = computeStreak(totals, 10, '2026-01-03');
    expect(r.current).toBe(2);
    expect(r.longest).toBe(2);
  });

  it('resets after a missed past day without freezes', () => {
    const totals = new Map([
      ['2026-01-01', 10],
      ['2026-01-03', 10],
    ]);
    expect(computeStreak(totals, 10, '2026-01-03').current).toBe(1);
  });

  it('earns a freeze at 7 days and spends it on a missed day', () => {
    const totals = new Map<string, number>();
    for (let d = 1; d <= 7; d++) totals.set(`2026-01-0${d}`, 10);
    totals.set('2026-01-09', 10);
    const r = computeStreak(totals, 10, '2026-01-09');
    expect(r.frozenDays).toEqual(['2026-01-08']);
    expect(r.current).toBe(8);
    expect(r.freezesAvailable).toBe(0);
  });
});

describe('computeKidStats determinism', () => {
  it('produces identical results regardless of review order', () => {
    const a = session('2026-02-01', 10);
    const b = session('2026-02-02', 20);
    const reviewA = { ...a, review_status: 'adjusted' as const, credited_minutes: 4 };
    const reviewB = { ...b, review_status: 'approved' as const, credited_minutes: 20, bonus_stars: 2 };
    const order1 = computeKidStats({ kid, sessions: [reviewA, reviewB], books: [], mode: 'provisional', today: '2026-02-02' });
    const order2 = computeKidStats({ kid, sessions: [reviewB, reviewA], books: [], mode: 'provisional', today: '2026-02-02' });
    expect(order1).toEqual(order2);
    expect(order1.totalApprovedMinutes).toBe(24);
    // 24 min * 10 + 2 stars * 10 + streak bonus (only day 2 met goal → 1*5)
    expect(order1.xp).toBe(240 + 20 + 5);
    expect(order1.streak.current).toBe(1);
  });

  it('lowering an approval removes XP exactly', () => {
    const s = session('2026-03-01', 15);
    const before = computeKidStats({ kid, sessions: [s], books: [], mode: 'provisional', today: '2026-03-01' });
    const after = computeKidStats({
      kid,
      sessions: [{ ...s, review_status: 'adjusted', credited_minutes: 0 }],
      books: [],
      mode: 'provisional',
      today: '2026-03-01',
    });
    expect(before.xp).toBe(150 + 5);
    expect(after.xp).toBe(0);
    expect(after.streak.current).toBe(0);
  });
});

describe('rewards', () => {
  const base: Reward = {
    id: 'r',
    kid_id: 'k1',
    parent_id: 'p',
    title: 'Ice cream',
    description: '',
    type: 'minutes',
    target_value: 30,
    min_daily_minutes: null,
    status: 'active',
    created_at: '2026-04-01T00:00:00',
    claimed_at: null,
    fulfilled_at: null,
  };

  it('counts approved minutes only, after creation', () => {
    const sessions = [
      session('2026-03-31', 50, { review_status: 'approved', credited_minutes: 50 }),
      session('2026-04-02', 20, { review_status: 'approved', credited_minutes: 20 }),
      session('2026-04-03', 40),
    ];
    const p = computeRewardProgress(base, sessions, [], '2026-04-03');
    expect(p.value).toBe(20);
    expect(p.status).toBe('active');
  });

  it('unlocks streak rewards and keeps claimed sticky', () => {
    const r: Reward = { ...base, type: 'streak', target_value: 3, min_daily_minutes: 5 };
    const sessions = ['2026-04-01', '2026-04-02', '2026-04-03'].map((d) =>
      session(d, 5, { review_status: 'approved', credited_minutes: 5 }),
    );
    expect(computeRewardProgress(r, sessions, [], '2026-04-03').status).toBe('unlocked');
    expect(computeRewardProgress({ ...r, status: 'claimed' }, [], [], '2026-04-03').status).toBe('claimed');
  });

  it('counts finished books', () => {
    const books: Book[] = [
      { id: 'b', kid_id: 'k1', parent_id: 'p', title: 'x', status: 'finished', started_at: '', finished_at: '2026-04-02T00:00:00' },
    ];
    const p = computeRewardProgress({ ...base, type: 'books', target_value: 1 }, [], books, '2026-04-03');
    expect(p.met).toBe(true);
  });
});

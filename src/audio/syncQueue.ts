import { db, type RecordingDraft } from '../data/idb';
import type { DataRepository } from '../data/repository';
import type { ReadingSession } from '../domain/types';
import { assembleChunks, deleteDraft } from './recorder';

export type SyncStatus = 'saving' | 'queued' | 'uploading' | 'uploaded' | 'error';

type Listener = () => void;

/**
 * Durable upload queue. A finished recording is first committed to the IndexedDB `outbox`
 * (blob + session row), and only then are the raw chunks deleted. The queue retries with
 * exponential backoff, whenever the browser comes back online, and on every app start.
 * Session id == recording id, so every step is idempotent and safe to repeat.
 */
export class SyncQueue {
  private status = new Map<string, SyncStatus>();
  private listeners = new Set<Listener>();
  private running = false;
  private retryTimer: number | null = null;
  private pendingCache: ReadingSession[] = [];

  constructor(private repo: DataRepository) {
    window.addEventListener('online', () => void this.process());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.process();
    });
    void this.refreshPending().then(() => this.process());
  }

  subscribe(cb: Listener) {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  private emit() {
    this.listeners.forEach((l) => l());
  }

  get(sessionId: string): SyncStatus | undefined {
    return this.status.get(sessionId);
  }
  /** Sessions safe on this device but not yet confirmed by the backend (shown with provisional credit). */
  pending(): ReadingSession[] {
    return this.pendingCache;
  }

  private async refreshPending() {
    const items = await (await db()).getAll('outbox');
    this.pendingCache = items.map((i) => i.session);
    for (const i of items) if (!this.status.has(i.id)) this.status.set(i.id, 'queued');
    this.emit();
  }

  /** Commit a finished recording to the outbox, then upload in the background. */
  async enqueue(draft: RecordingDraft, blob: Blob | null, parentId: string): Promise<ReadingSession> {
    this.status.set(draft.id, 'saving');
    this.emit();
    const audio = blob ?? (await assembleChunks(draft.id, draft.mime));
    const session: ReadingSession = {
      id: draft.id,
      kid_id: draft.kidId,
      parent_id: parentId,
      book_id: draft.bookId,
      book_title: draft.bookTitle,
      audio_storage_path: null,
      audio_mime: draft.mime,
      recorded_seconds: Math.round(draft.recordedSeconds),
      active_speech_seconds: Math.round(Math.min(draft.activeSeconds, draft.recordedSeconds)),
      silence_segments: draft.silenceSegments,
      waveform: draft.waveform,
      credited_minutes: 0,
      review_status: 'pending',
      parent_note: null,
      bonus_stars: 0,
      transcript: null,
      transcript_segments: null,
      word_count: null,
      xp_awarded: 0,
      created_at: draft.startedAt,
      reviewed_at: null,
      audio_pruned_at: null,
    };
    await (await db()).put('outbox', { id: session.id, session, blob: audio, attempts: 0, lastError: null, createdAt: Date.now() });
    await deleteDraft(draft.id);
    this.status.set(session.id, 'queued');
    await this.refreshPending();
    void this.process();
    return session;
  }

  async process(): Promise<void> {
    if (this.running) return;
    if (!navigator.onLine && this.repo.mode === 'supabase') return;
    if (!(await this.repo.getUser())) return;
    this.running = true;
    let failures = 0;
    let maxAttempts = 0;
    try {
      const d = await db();
      for (const item of await d.getAll('outbox')) {
        this.status.set(item.id, 'uploading');
        this.emit();
        try {
          await this.repo.uploadSession({ session: item.session, blob: item.blob });
          await d.delete('outbox', item.id);
          this.status.set(item.id, 'uploaded');
        } catch (e) {
          failures++;
          const attempts = item.attempts + 1;
          maxAttempts = Math.max(maxAttempts, attempts);
          await d.put('outbox', { ...item, attempts, lastError: String((e as Error)?.message ?? e) });
          this.status.set(item.id, navigator.onLine ? 'error' : 'queued');
        }
        await this.refreshPending();
      }
    } finally {
      this.running = false;
    }
    if (failures) this.scheduleRetry(maxAttempts);
  }

  private scheduleRetry(attempts: number) {
    if (this.retryTimer) clearTimeout(this.retryTimer);
    const delay = Math.min(5 * 60_000, 2000 * 2 ** Math.min(attempts, 8));
    this.retryTimer = window.setTimeout(() => void this.process(), delay);
  }
}

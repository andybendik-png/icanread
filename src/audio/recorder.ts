import { db, type RecordingDraft } from '../data/idb';
import { VadTracker, rmsOf, type VadState } from './vad';
import { uid } from '../lib/ids';

export const TARGET_BITRATE = 24_000;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/aac', 'audio/ogg;codecs=opus'];
const CHUNK_MS = 4000;
const TICK_MS = 100;
const DRAFT_SAVE_MS = 2000;

/** Opus/WebM on Chrome/Firefox/Android, AAC/MP4 on iOS Safari. */
export function pickMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME_CANDIDATES.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';
}

export function canRecord(): boolean {
  return typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
}

export interface FinishedRecording {
  draft: RecordingDraft;
  blob: Blob;
}

type Draft = RecordingDraft & { vad?: VadState };

/**
 * Offline-first recorder. Every 4 s the compressed chunk is written to IndexedDB, and the VAD/timer
 * state is checkpointed every 2 s — a reload, a locked iPad or a crashed tab loses at most a few
 * seconds, and `recoverDrafts()` rebuilds the recording on next launch.
 */
export class Recorder {
  readonly id = uid();
  private stream: MediaStream | null = null;
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private rec: MediaRecorder | null = null;
  private vad = new VadTracker();
  private seq = 0;
  private pendingWrites: Promise<unknown>[] = [];
  private timer: number | null = null;
  private lastTick = 0;
  private lastSave = 0;
  private wakeLock: WakeLockSentinel | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private draft!: Draft;
  /** Smoothed 0..1 mic level for the 3D mascot & meter. Read every frame, no React re-render. */
  level = 0;
  speaking = false;
  state: 'idle' | 'recording' | 'paused' | 'stopped' = 'idle';

  constructor(private opts: { kidId: string; bookId: string | null; bookTitle: string }) {}

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const mime = pickMime();
    this.rec = new MediaRecorder(this.stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: TARGET_BITRATE });

    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    await this.ctx.resume();
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 2048;
    this.buf = new Float32Array(this.analyser.fftSize);
    this.ctx.createMediaStreamSource(this.stream).connect(this.analyser);

    this.draft = {
      id: this.id,
      kidId: this.opts.kidId,
      bookId: this.opts.bookId,
      bookTitle: this.opts.bookTitle,
      mime: this.rec.mimeType || mime || 'audio/webm',
      startedAt: new Date().toISOString(),
      recordedSeconds: 0,
      activeSeconds: 0,
      silenceSegments: [],
      waveform: [],
      updatedAt: Date.now(),
    };
    await (await db()).put('drafts', this.draft);

    this.rec.ondataavailable = (e) => {
      if (!e.data || e.data.size === 0) return;
      const seq = this.seq++;
      this.pendingWrites.push(db().then((d) => d.put('chunks', { recordingId: this.id, seq, blob: e.data })));
    };
    this.rec.start(CHUNK_MS);
    this.state = 'recording';
    this.lastTick = performance.now();
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
    void this.acquireWakeLock();
  }

  private async acquireWakeLock() {
    try {
      this.wakeLock = (await navigator.wakeLock?.request('screen')) ?? null;
    } catch {
      /* not supported / denied — recording still works */
    }
  }

  private tick() {
    const now = performance.now();
    const dt = (now - this.lastTick) / 1000;
    this.lastTick = now;
    if (this.state !== 'recording' || !this.analyser || !this.buf) {
      this.level *= 0.8;
      return;
    }
    this.analyser.getFloatTimeDomainData(this.buf);
    const rms = rmsOf(this.buf);
    this.speaking = this.vad.push(rms, dt);
    const target = Math.min(1, rms / 0.2);
    this.level += (target - this.level) * (target > this.level ? 0.5 : 0.15);
    if (now - this.lastSave > DRAFT_SAVE_MS) {
      this.lastSave = now;
      void this.saveDraft();
    }
  }

  private snapshot(): Draft {
    return {
      ...this.draft,
      recordedSeconds: this.vad.recordedSeconds(),
      activeSeconds: this.vad.activeSeconds(),
      silenceSegments: this.vad.silenceSegments(),
      waveform: this.vad.s.waveform,
      vad: this.vad.s,
      updatedAt: Date.now(),
    };
  }

  private async saveDraft() {
    await (await db()).put('drafts', this.snapshot());
  }

  get elapsed(): number {
    return this.vad.recordedSeconds();
  }
  get activeSeconds(): number {
    return this.vad.activeSeconds();
  }

  pause() {
    if (this.state !== 'recording') return;
    this.rec?.pause();
    this.state = 'paused';
    void this.saveDraft();
  }
  resume() {
    if (this.state !== 'paused') return;
    this.rec?.resume();
    this.lastTick = performance.now();
    this.state = 'recording';
  }

  async stop(): Promise<FinishedRecording> {
    if (!this.rec) throw new Error('not_started');
    const stopped = new Promise<void>((res) => this.rec!.addEventListener('stop', () => res(), { once: true }));
    if (this.rec.state !== 'inactive') this.rec.stop();
    await stopped;
    this.state = 'stopped';
    this.cleanup();
    await Promise.all(this.pendingWrites);
    const draft = this.snapshot();
    await (await db()).put('drafts', draft);
    const blob = await assembleChunks(this.id, draft.mime);
    return { draft, blob };
  }

  /** Leaving the screen mid-recording: flush & keep everything as a recoverable draft. */
  abandon() {
    if (this.state === 'stopped' || this.state === 'idle') return;
    void this.saveDraft();
    try {
      if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    } catch {
      /* ignore */
    }
    this.state = 'stopped';
    this.cleanup();
  }

  /** Abort without saving anything. */
  async discard() {
    try {
      if (this.rec && this.rec.state !== 'inactive') this.rec.stop();
    } catch {
      /* ignore */
    }
    this.cleanup();
    await Promise.all(this.pendingWrites);
    await deleteDraft(this.id);
  }

  private cleanup() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close().catch(() => undefined);
    void this.wakeLock?.release().catch(() => undefined);
    this.level = 0;
  }
}

export async function assembleChunks(recordingId: string, mime: string): Promise<Blob> {
  const d = await db();
  const chunks = await d.getAllFromIndex('chunks', 'recording', recordingId);
  chunks.sort((a, b) => a.seq - b.seq);
  return new Blob(chunks.map((c) => c.blob), { type: mime.split(';')[0] });
}

export async function deleteDraft(recordingId: string) {
  const d = await db();
  const tx = d.transaction(['chunks', 'drafts'], 'readwrite');
  const keys = await tx.objectStore('chunks').index('recording').getAllKeys(recordingId);
  await Promise.all(keys.map((k) => tx.objectStore('chunks').delete(k)));
  await tx.objectStore('drafts').delete(recordingId);
  await tx.done;
}

/** Drafts left behind by a reload/crash that contain audio. Ignores ones still being written by this tab. */
export async function findOrphanDrafts(kidId: string, activeId?: string): Promise<RecordingDraft[]> {
  const d = await db();
  const drafts = (await d.getAll('drafts')).filter((x) => x.kidId === kidId && x.id !== activeId);
  const out: RecordingDraft[] = [];
  for (const dr of drafts) {
    const n = await d.countFromIndex('chunks', 'recording', dr.id);
    if (n > 0 && dr.recordedSeconds >= 5) out.push(dr);
    else await deleteDraft(dr.id);
  }
  return out;
}

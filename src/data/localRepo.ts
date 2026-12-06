import { db } from './idb';
import {
  ParentLockedError,
  type AuthUser,
  type DataRepository,
  type KidDraft,
  type ReviewInput,
  type RewardDraft,
  type UploadJob,
} from './repository';
import { simulateTranscript } from './simulate';
import { hashSecret, isValidPin, verifySecret } from '../lib/crypto';
import { nowIso, uid } from '../lib/ids';
import { renderSessionEmail } from '../../supabase/functions/_shared/emailTemplate.ts';
import type { Book, EmailPreview, Kid, KidTheme, ParentProfile, ReadingSession, Reward } from '../domain/types';
import { KID_THEMES } from '../domain/types';

const SESSION_KEY = 'lh.local.user';
const UNLOCK_KEY = 'lh.local.unlockUntil';
export const UNLOCK_MS = 15 * 60 * 1000;

/**
 * Local Dev Mode: a complete in-browser backend on IndexedDB. Same contract and the same
 * parent-lock rules as Supabase, so the full app is usable before any API keys exist.
 */
export class LocalRepository implements DataRepository {
  readonly mode = 'local' as const;
  private authListeners = new Set<(u: AuthUser | null) => void>();
  private changeListeners = new Set<() => void>();

  private user(): AuthUser | null {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? (JSON.parse(raw) as AuthUser) : null;
  }
  private requireUser(): AuthUser {
    const u = this.user();
    if (!u) throw new Error('not_authenticated');
    return u;
  }
  private requireParent(): AuthUser {
    if (!this.isParentUnlocked()) throw new ParentLockedError();
    return this.requireUser();
  }
  private emit() {
    this.changeListeners.forEach((cb) => cb());
  }
  private setUser(u: AuthUser | null) {
    if (u) localStorage.setItem(SESSION_KEY, JSON.stringify(u));
    else localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(UNLOCK_KEY);
    this.authListeners.forEach((cb) => cb(u));
  }

  // ---------- auth ----------
  async getUser() {
    return this.user();
  }
  async signUp(email: string, password: string) {
    const d = await db();
    const normalized = email.trim().toLowerCase();
    if (password.length < 8) throw new Error('weak_password');
    if (await d.getFromIndex('users', 'email', normalized)) throw new Error('email_taken');
    const id = uid();
    await d.put('users', { id, email: normalized, password_hash: await hashSecret(password) });
    const profile: ParentProfile = {
      id,
      email: normalized,
      language: navigator.language?.toLowerCase().startsWith('da') ? 'da' : 'en',
      pin_hash: null,
      approval_mode: 'provisional',
      audio_retention_days: null,
      created_at: nowIso(),
    };
    await d.put('profiles', profile);
    const u = { id, email: normalized };
    this.setUser(u);
    return u;
  }
  async signIn(email: string, password: string) {
    const d = await db();
    const row = await d.getFromIndex('users', 'email', email.trim().toLowerCase());
    if (!row || !(await verifySecret(password, row.password_hash))) throw new Error('invalid_credentials');
    const u = { id: row.id, email: row.email };
    this.setUser(u);
    return u;
  }
  async signOut() {
    this.setUser(null);
  }
  onAuthChange(cb: (u: AuthUser | null) => void) {
    this.authListeners.add(cb);
    return () => this.authListeners.delete(cb);
  }
  onChange(cb: () => void) {
    this.changeListeners.add(cb);
    return () => this.changeListeners.delete(cb);
  }

  // ---------- profile / PIN ----------
  async getProfile() {
    const u = this.user();
    return u ? ((await (await db()).get('profiles', u.id)) ?? null) : null;
  }
  async setPin(newPin: string, currentPin?: string) {
    const u = this.requireUser();
    if (!isValidPin(newPin)) throw new Error('invalid_pin');
    const d = await db();
    const p = (await d.get('profiles', u.id))!;
    if (p.pin_hash && !(await verifySecret(currentPin ?? '', p.pin_hash))) throw new Error('wrong_pin');
    await d.put('profiles', { ...p, pin_hash: await hashSecret(newPin) });
    sessionStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_MS));
    this.emit();
  }
  async unlockParent(pin: string) {
    const p = await this.getProfile();
    if (!p || !(await verifySecret(pin, p.pin_hash))) return false;
    sessionStorage.setItem(UNLOCK_KEY, String(Date.now() + UNLOCK_MS));
    return true;
  }
  async lockParent() {
    sessionStorage.removeItem(UNLOCK_KEY);
  }
  isParentUnlocked() {
    return Number(sessionStorage.getItem(UNLOCK_KEY) ?? 0) > Date.now();
  }
  async updateProfile(patch: Partial<Pick<ParentProfile, 'language' | 'approval_mode' | 'audio_retention_days'>>) {
    const u = this.requireUser();
    const onlyLanguage = Object.keys(patch).every((k) => k === 'language');
    if (!onlyLanguage) this.requireParent();
    const d = await db();
    const next = { ...(await d.get('profiles', u.id))!, ...patch };
    await d.put('profiles', next);
    this.emit();
    return next;
  }

  // ---------- kids ----------
  async listKids() {
    const u = this.requireUser();
    const all = await (await db()).getAllFromIndex('kids', 'parent', u.id);
    // Kids created before themes existed default to the neutral theme.
    return all.map((k) => ({ ...k, theme: k.theme ?? 'explorer' })).sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  async setKidTheme(id: string, theme: KidTheme) {
    if (!KID_THEMES.includes(theme)) throw new Error('invalid_theme');
    const d = await db();
    const k = await d.get('kids', id);
    if (!k || k.parent_id !== this.requireUser().id) throw new Error('not_found');
    await d.put('kids', { ...k, theme });
    this.emit();
  }
  async saveKid(draft: KidDraft) {
    const u = this.requireParent();
    const d = await db();
    const existing = draft.id ? await d.get('kids', draft.id) : undefined;
    const kid: Kid = {
      xp: 0,
      level: 1,
      current_streak: 0,
      longest_streak: 0,
      created_at: nowIso(),
      ...existing,
      ...draft,
      id: draft.id ?? uid(),
      parent_id: u.id,
    };
    await d.put('kids', kid);
    this.emit();
    return kid;
  }
  async deleteKid(id: string) {
    this.requireParent();
    const d = await db();
    const tx = d.transaction(['kids', 'books', 'sessions', 'rewards', 'audio'], 'readwrite');
    await tx.objectStore('kids').delete(id);
    for (const store of ['books', 'sessions', 'rewards'] as const) {
      for (const row of await tx.objectStore(store).getAll()) {
        if (row.kid_id === id) {
          await tx.objectStore(store).delete(row.id);
          if (store === 'sessions') await tx.objectStore('audio').delete(row.id);
        }
      }
    }
    await tx.done;
    this.emit();
  }
  async cacheKidStats(id: string, stats: Pick<Kid, 'xp' | 'level' | 'current_streak' | 'longest_streak'>) {
    const d = await db();
    const k = await d.get('kids', id);
    if (!k) return;
    if (k.xp === stats.xp && k.level === stats.level && k.current_streak === stats.current_streak && k.longest_streak === stats.longest_streak) return;
    await d.put('kids', { ...k, ...stats });
  }

  // ---------- books ----------
  async listBooks(kidId?: string) {
    const u = this.requireUser();
    const all = await (await db()).getAllFromIndex('books', 'parent', u.id);
    return all.filter((b) => !kidId || b.kid_id === kidId).sort((a, b) => b.started_at.localeCompare(a.started_at));
  }
  async addBook(kidId: string, title: string) {
    const u = this.requireUser();
    const book: Book = { id: uid(), kid_id: kidId, parent_id: u.id, title: title.trim().slice(0, 120), status: 'reading', started_at: nowIso(), finished_at: null };
    await (await db()).put('books', book);
    this.emit();
    return book;
  }
  async finishBook(bookId: string) {
    const d = await db();
    const b = await d.get('books', bookId);
    if (!b) throw new Error('not_found');
    const next: Book = b.status === 'finished' ? b : { ...b, status: 'finished', finished_at: nowIso() };
    await d.put('books', next);
    this.emit();
    return next;
  }
  async deleteBook(bookId: string) {
    this.requireParent();
    await (await db()).delete('books', bookId);
    this.emit();
  }

  // ---------- sessions ----------
  async listSessions(kidId?: string) {
    const u = this.requireUser();
    const all = await (await db()).getAllFromIndex('sessions', 'parent', u.id);
    return all.filter((s) => !kidId || s.kid_id === kidId).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
  async getSession(id: string) {
    return (await (await db()).get('sessions', id)) ?? null;
  }
  async uploadSession({ session, blob }: UploadJob) {
    const u = this.requireUser();
    const d = await db();
    // Kid-created sessions always start pending with server-controlled review fields.
    const row: ReadingSession = {
      ...session,
      parent_id: u.id,
      review_status: 'pending',
      credited_minutes: 0,
      parent_note: null,
      bonus_stars: 0,
      reviewed_at: null,
      audio_storage_path: `local/${session.id}`,
    };
    await d.put('audio', { id: session.id, blob, mime: session.audio_mime ?? blob.type });
    await d.put('sessions', row);
    this.emit();
    // Simulated "Edge Function": transcription + email preview after a short delay.
    setTimeout(() => void this.simulateProcessing(session.id), 1500);
  }
  private async simulateProcessing(sessionId: string) {
    const d = await db();
    const s = await d.get('sessions', sessionId);
    if (!s) return;
    const kid = await d.get('kids', s.kid_id);
    const profile = await d.get('profiles', s.parent_id);
    if (!kid || !profile) return;
    const sim = simulateTranscript(s, kid.language);
    const updated: ReadingSession = { ...s, transcript: sim.transcript, transcript_segments: sim.segments, word_count: sim.wordCount };
    await d.put('sessions', updated);
    const email = renderSessionEmail({
      lang: profile.language,
      kidName: kid.name,
      bookTitle: s.book_title,
      recordedMinutes: Math.round(s.recorded_seconds / 60),
      activeMinutes: Math.round(s.active_speech_seconds / 60),
      transcriptPreview: sim.transcript,
      reviewUrl: `${location.origin}/parent/review/${s.id}`,
      approvalMode: profile.approval_mode,
    });
    await d.put('emails', { id: uid(), parent_id: profile.id, to: profile.email, subject: email.subject, html: email.html, created_at: nowIso(), session_id: s.id });
    this.emit();
  }
  async reviewSession(id: string, input: ReviewInput) {
    this.requireParent();
    const d = await db();
    const s = await d.get('sessions', id);
    if (!s) throw new Error('not_found');
    const max = Math.ceil(s.recorded_seconds / 60);
    const next: ReadingSession = {
      ...s,
      credited_minutes: Math.max(0, Math.min(max, Math.round(input.credited_minutes))),
      review_status: input.review_status,
      parent_note: input.parent_note?.trim() || null,
      bonus_stars: Math.max(0, Math.min(3, input.bonus_stars)),
      reviewed_at: nowIso(),
    };
    await d.put('sessions', next);
    this.emit();
    return next;
  }
  async getAudioUrl(session: ReadingSession) {
    this.requireParent();
    const a = await (await db()).get('audio', session.id);
    return a ? URL.createObjectURL(a.blob) : null;
  }
  async deleteSession(id: string) {
    this.requireParent();
    const d = await db();
    await d.delete('sessions', id);
    await d.delete('audio', id);
    this.emit();
  }
  async pruneOldAudio() {
    const p = await this.getProfile();
    if (!p?.audio_retention_days) return 0;
    const cutoff = new Date(Date.now() - p.audio_retention_days * 86_400_000).toISOString();
    const d = await db();
    let n = 0;
    for (const s of await this.listSessions()) {
      if (s.created_at < cutoff && !s.audio_pruned_at && s.audio_storage_path) {
        await d.delete('audio', s.id);
        await d.put('sessions', { ...s, audio_storage_path: null, audio_pruned_at: nowIso() });
        n++;
      }
    }
    if (n) this.emit();
    return n;
  }

  // ---------- rewards ----------
  async listRewards(kidId?: string) {
    const u = this.requireUser();
    const all = await (await db()).getAllFromIndex('rewards', 'parent', u.id);
    return all.filter((r) => !kidId || r.kid_id === kidId).sort((a, b) => a.created_at.localeCompare(b.created_at));
  }
  async saveReward(draft: RewardDraft) {
    const u = this.requireParent();
    const d = await db();
    const existing = draft.id ? await d.get('rewards', draft.id) : undefined;
    const r: Reward = {
      status: 'active',
      created_at: nowIso(),
      claimed_at: null,
      fulfilled_at: null,
      ...existing,
      ...draft,
      id: draft.id ?? uid(),
      parent_id: u.id,
    };
    await d.put('rewards', r);
    this.emit();
    return r;
  }
  async claimReward(id: string) {
    const d = await db();
    const r = await d.get('rewards', id);
    if (!r) throw new Error('not_found');
    if (r.status === 'claimed' || r.status === 'fulfilled') return r;
    const next: Reward = { ...r, status: 'claimed', claimed_at: nowIso() };
    await d.put('rewards', next);
    this.emit();
    return next;
  }
  async fulfillReward(id: string) {
    this.requireParent();
    const d = await db();
    const r = await d.get('rewards', id);
    if (!r) throw new Error('not_found');
    const next: Reward = { ...r, status: 'fulfilled', fulfilled_at: nowIso() };
    await d.put('rewards', next);
    this.emit();
    return next;
  }
  async deleteReward(id: string) {
    this.requireParent();
    await (await db()).delete('rewards', id);
    this.emit();
  }

  async listEmails(): Promise<EmailPreview[]> {
    const u = this.requireUser();
    const all = await (await db()).getAll('emails');
    return all.filter((e) => e.parent_id === u.id).sort((a, b) => b.created_at.localeCompare(a.created_at));
  }
}

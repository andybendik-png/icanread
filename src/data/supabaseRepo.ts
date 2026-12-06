import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js';
import {
  ParentLockedError,
  type AuthUser,
  type DataRepository,
  type KidDraft,
  type ReviewInput,
  type RewardDraft,
  type UploadJob,
} from './repository';
import { isValidPin } from '../lib/crypto';
import type { Book, Kid, KidTheme, ParentProfile, ReadingSession, Reward } from '../domain/types';

const PROFILE_COLS = 'id,email,language,approval_mode,audio_retention_days,created_at,has_pin';
const UNLOCK_KEY = 'lh.sb.unlockUntil';
export const AUDIO_BUCKET = 'reading-audio';

function toUser(u: User | null | undefined): AuthUser | null {
  return u ? { id: u.id, email: u.email ?? '' } : null;
}

function must<T>(res: { data: T | null; error: { message: string; code?: string } | null }): T {
  if (res.error) {
    // RLS rejections surface as 42501 / PGRST errors → map to the same lock error the UI handles.
    if (res.error.code === '42501' || /parent_locked/.test(res.error.message)) throw new ParentLockedError();
    throw new Error(res.error.message);
  }
  return res.data as T;
}

function extFor(mime: string | null): string {
  if (!mime) return 'webm';
  if (mime.includes('mp4') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

/**
 * Supabase adapter. Security is NOT enforced here — it is enforced by Postgres RLS, column
 * grants, guard triggers and storage policies (see supabase/migrations). This class only mirrors
 * the server's unlock window so the UI knows when to show the PIN pad.
 */
export class SupabaseRepository implements DataRepository {
  readonly mode = 'supabase' as const;
  readonly sb: SupabaseClient;
  private changeListeners = new Set<() => void>();
  private uid: string | null = null;

  constructor(url: string, anonKey: string) {
    this.sb = createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    this.sb.auth.onAuthStateChange((_e, session) => {
      this.uid = session?.user.id ?? null;
    });
  }

  private emit() {
    this.changeListeners.forEach((cb) => cb());
  }
  onChange(cb: () => void) {
    this.changeListeners.add(cb);
    return () => this.changeListeners.delete(cb);
  }
  private async requireUid(): Promise<string> {
    if (this.uid) return this.uid;
    const { data } = await this.sb.auth.getUser();
    if (!data.user) throw new Error('not_authenticated');
    this.uid = data.user.id;
    return this.uid;
  }

  // ---------- auth ----------
  async getUser() {
    const { data } = await this.sb.auth.getSession();
    this.uid = data.session?.user.id ?? null;
    return toUser(data.session?.user);
  }
  async signUp(email: string, password: string) {
    const { data, error } = await this.sb.auth.signUp({ email, password, options: { emailRedirectTo: location.origin } });
    if (error) throw new Error(error.message);
    if (!data.session) throw new Error('confirm_email');
    return toUser(data.user)!;
  }
  async signIn(email: string, password: string) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) throw new Error('invalid_credentials');
    return toUser(data.user)!;
  }
  async signOut() {
    sessionStorage.removeItem(UNLOCK_KEY);
    await this.sb.rpc('lock_parent');
    await this.sb.auth.signOut();
  }
  onAuthChange(cb: (u: AuthUser | null) => void) {
    const { data } = this.sb.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'INITIAL_SESSION') cb(toUser(session?.user));
    });
    return () => data.subscription.unsubscribe();
  }

  // ---------- profile / PIN ----------
  async getProfile(): Promise<ParentProfile | null> {
    const id = await this.requireUid();
    const row = must(await this.sb.from('profiles').select(PROFILE_COLS).eq('id', id).maybeSingle()) as
      | (Omit<ParentProfile, 'pin_hash'> & { has_pin: boolean })
      | null;
    if (!row) return null;
    const { has_pin, ...rest } = row;
    // The real hash never leaves Postgres; the UI only needs to know whether one exists.
    return { ...rest, pin_hash: has_pin ? 'server' : null };
  }
  async setPin(newPin: string, currentPin?: string) {
    if (!isValidPin(newPin)) throw new Error('invalid_pin');
    const { error } = await this.sb.rpc('set_parent_pin', { new_pin: newPin, current_pin: currentPin ?? null });
    if (error) throw new Error(/wrong_pin/.test(error.message) ? 'wrong_pin' : error.message);
    await this.unlockParent(newPin);
  }
  async unlockParent(pin: string) {
    const { data, error } = await this.sb.rpc('unlock_parent', { pin });
    if (error) throw new Error(/too_many_attempts/.test(error.message) ? 'too_many_attempts' : error.message);
    if (!data) return false;
    sessionStorage.setItem(UNLOCK_KEY, String(new Date(data as string).getTime()));
    return true;
  }
  async lockParent() {
    sessionStorage.removeItem(UNLOCK_KEY);
    await this.sb.rpc('lock_parent');
  }
  isParentUnlocked() {
    return Number(sessionStorage.getItem(UNLOCK_KEY) ?? 0) > Date.now();
  }
  async updateProfile(patch: Partial<Pick<ParentProfile, 'language' | 'approval_mode' | 'audio_retention_days'>>) {
    const id = await this.requireUid();
    must(await this.sb.from('profiles').update(patch).eq('id', id));
    this.emit();
    return (await this.getProfile())!;
  }

  // ---------- kids ----------
  async listKids() {
    return must(await this.sb.from('kids').select('*').order('created_at')) as Kid[];
  }
  async saveKid(draft: KidDraft) {
    const parent_id = await this.requireUid();
    const row = must(await this.sb.from('kids').upsert({ ...draft, parent_id }).select('*').single()) as Kid;
    this.emit();
    return row;
  }
  async deleteKid(id: string) {
    must(await this.sb.from('kids').delete().eq('id', id));
    this.emit();
  }
  async setKidTheme(id: string, theme: KidTheme) {
    const { error } = await this.sb.rpc('set_kid_theme', { kid: id, p_theme: theme });
    if (error) throw new Error(error.message);
    this.emit();
  }
  async cacheKidStats(id: string, s: Pick<Kid, 'xp' | 'level' | 'current_streak' | 'longest_streak'>) {
    await this.sb.rpc('cache_kid_stats', { kid: id, p_xp: s.xp, p_level: s.level, p_current: s.current_streak, p_longest: s.longest_streak });
  }

  // ---------- books ----------
  async listBooks(kidId?: string) {
    let q = this.sb.from('books').select('*').order('started_at', { ascending: false });
    if (kidId) q = q.eq('kid_id', kidId);
    return must(await q) as Book[];
  }
  async addBook(kidId: string, title: string) {
    const parent_id = await this.requireUid();
    const row = must(await this.sb.from('books').insert({ kid_id: kidId, parent_id, title: title.trim().slice(0, 120) }).select('*').single()) as Book;
    this.emit();
    return row;
  }
  async finishBook(bookId: string) {
    const row = must(
      await this.sb.from('books').update({ status: 'finished', finished_at: new Date().toISOString() }).eq('id', bookId).select('*').single(),
    ) as Book;
    this.emit();
    return row;
  }
  async deleteBook(bookId: string) {
    must(await this.sb.from('books').delete().eq('id', bookId));
    this.emit();
  }

  // ---------- sessions ----------
  async listSessions(kidId?: string) {
    let q = this.sb.from('reading_sessions').select('*').order('created_at', { ascending: false });
    if (kidId) q = q.eq('kid_id', kidId);
    return must(await q) as ReadingSession[];
  }
  async getSession(id: string) {
    return must(await this.sb.from('reading_sessions').select('*').eq('id', id).maybeSingle()) as ReadingSession | null;
  }
  /**
   * Idempotent: safe to retry after any partial failure (upload → row → process).
   * Storage path is `{parent_id}/{kid_id}/{session_id}.{ext}` — storage policies key off the first folder.
   */
  async uploadSession({ session, blob }: UploadJob) {
    const parent_id = await this.requireUid();
    const path = `${parent_id}/${session.kid_id}/${session.id}.${extFor(session.audio_mime)}`;
    const up = await this.sb.storage.from(AUDIO_BUCKET).upload(path, blob, { contentType: session.audio_mime ?? blob.type, upsert: false });
    if (up.error && !/exists|Duplicate/i.test(up.error.message)) throw new Error(up.error.message);

    // Review fields are forced to defaults by a DB trigger regardless of what we send.
    const { id, kid_id, book_id, book_title, audio_mime, recorded_seconds, active_speech_seconds, silence_segments, waveform, created_at } = session;
    const ins = await this.sb
      .from('reading_sessions')
      .upsert(
        { id, kid_id, parent_id, book_id, book_title, audio_mime, recorded_seconds, active_speech_seconds, silence_segments, waveform, created_at, audio_storage_path: path },
        { onConflict: 'id', ignoreDuplicates: true },
      );
    if (ins.error) throw new Error(ins.error.message);
    this.emit();

    // Fire-and-forget transcription + parent email. The function is idempotent server-side.
    void this.sb.functions.invoke('process-session', { body: { session_id: id, app_url: location.origin } }).then(() => this.emit());
  }
  async reviewSession(id: string, input: ReviewInput) {
    const row = must(
      await this.sb
        .from('reading_sessions')
        .update({ ...input, parent_note: input.parent_note?.trim() || null, reviewed_at: new Date().toISOString() })
        .eq('id', id)
        .select('*')
        .single(),
    ) as ReadingSession;
    this.emit();
    return row;
  }
  async getAudioUrl(session: ReadingSession) {
    if (!session.audio_storage_path) return null;
    if (!this.isParentUnlocked()) throw new ParentLockedError();
    // Storage SELECT policy requires an active server-side parent unlock; URL lives 10 minutes.
    const { data, error } = await this.sb.storage.from(AUDIO_BUCKET).createSignedUrl(session.audio_storage_path, 600);
    if (error) throw new ParentLockedError();
    return data.signedUrl;
  }
  async deleteSession(id: string) {
    const s = await this.getSession(id);
    if (s?.audio_storage_path) await this.sb.storage.from(AUDIO_BUCKET).remove([s.audio_storage_path]);
    must(await this.sb.from('reading_sessions').delete().eq('id', id));
    this.emit();
  }
  async pruneOldAudio() {
    const p = await this.getProfile();
    if (!p?.audio_retention_days) return 0;
    const cutoff = new Date(Date.now() - p.audio_retention_days * 86_400_000).toISOString();
    const old = must(
      await this.sb.from('reading_sessions').select('id,audio_storage_path').lt('created_at', cutoff).not('audio_storage_path', 'is', null),
    ) as { id: string; audio_storage_path: string }[];
    if (!old.length) return 0;
    await this.sb.storage.from(AUDIO_BUCKET).remove(old.map((o) => o.audio_storage_path));
    must(
      await this.sb
        .from('reading_sessions')
        .update({ audio_storage_path: null, audio_pruned_at: new Date().toISOString() })
        .in('id', old.map((o) => o.id)),
    );
    this.emit();
    return old.length;
  }

  // ---------- rewards ----------
  async listRewards(kidId?: string) {
    let q = this.sb.from('rewards').select('*').order('created_at');
    if (kidId) q = q.eq('kid_id', kidId);
    return must(await q) as Reward[];
  }
  async saveReward(draft: RewardDraft) {
    const parent_id = await this.requireUid();
    const row = must(await this.sb.from('rewards').upsert({ ...draft, parent_id }).select('*').single()) as Reward;
    this.emit();
    return row;
  }
  async claimReward(id: string) {
    const row = must(
      await this.sb.from('rewards').update({ status: 'claimed', claimed_at: new Date().toISOString() }).eq('id', id).select('*').single(),
    ) as Reward;
    this.emit();
    return row;
  }
  async fulfillReward(id: string) {
    const row = must(
      await this.sb.from('rewards').update({ status: 'fulfilled', fulfilled_at: new Date().toISOString() }).eq('id', id).select('*').single(),
    ) as Reward;
    this.emit();
    return row;
  }
  async deleteReward(id: string) {
    must(await this.sb.from('rewards').delete().eq('id', id));
    this.emit();
  }
}

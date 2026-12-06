import type {
  Book,
  KidTheme,
  EmailPreview,
  Kid,
  ParentProfile,
  ReadingSession,
  ReviewStatus,
  Reward,
} from '../domain/types';

export interface AuthUser {
  id: string;
  email: string;
}

export interface ReviewInput {
  credited_minutes: number;
  review_status: Exclude<ReviewStatus, 'pending'>;
  parent_note: string | null;
  bonus_stars: number;
}

export type KidDraft = Omit<Kid, 'id' | 'parent_id' | 'created_at' | 'xp' | 'level' | 'current_streak' | 'longest_streak'> & {
  id?: string;
};

export type RewardDraft = Pick<Reward, 'kid_id' | 'title' | 'description' | 'type' | 'target_value' | 'min_daily_minutes'> & {
  id?: string;
};

/** What the sync queue hands to the backend once a recording is safe on the device. */
export interface UploadJob {
  session: ReadingSession;
  blob: Blob;
}

export class ParentLockedError extends Error {
  constructor() {
    super('parent_locked');
  }
}

/**
 * Single seam between UI and storage. `LocalRepository` (IndexedDB) and `SupabaseRepository`
 * implement it identically, so every screen works unchanged in Local Dev Mode and in the cloud.
 *
 * Methods marked 🔒 require a parent unlock (PIN verified within the unlock window). The local
 * adapter enforces this in JS; the Supabase adapter is enforced by Postgres RLS + triggers.
 */
export interface DataRepository {
  readonly mode: 'local' | 'supabase';

  // auth
  getUser(): Promise<AuthUser | null>;
  signUp(email: string, password: string): Promise<AuthUser>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signOut(): Promise<void>;
  onAuthChange(cb: (u: AuthUser | null) => void): () => void;

  // parent profile & PIN
  getProfile(): Promise<ParentProfile | null>;
  /** First-time PIN set needs no current PIN; changing it does. */
  setPin(newPin: string, currentPin?: string): Promise<void>;
  /** Verifies the PIN and opens a short parent unlock window (server-side in Supabase mode). */
  unlockParent(pin: string): Promise<boolean>;
  lockParent(): Promise<void>;
  isParentUnlocked(): boolean;
  updateProfile(patch: Partial<Pick<ParentProfile, 'language' | 'approval_mode' | 'audio_retention_days'>>): Promise<ParentProfile>; // 🔒 (except language during onboarding)

  // kids
  listKids(): Promise<Kid[]>;
  saveKid(draft: KidDraft): Promise<Kid>; // 🔒
  deleteKid(id: string): Promise<void>; // 🔒
  /** Kids may switch their own theme without the parent PIN (cosmetic only). */
  setKidTheme(id: string, theme: KidTheme): Promise<void>;
  cacheKidStats(id: string, stats: Pick<Kid, 'xp' | 'level' | 'current_streak' | 'longest_streak'>): Promise<void>;

  // books (kids may add & finish, never delete)
  listBooks(kidId?: string): Promise<Book[]>;
  addBook(kidId: string, title: string): Promise<Book>;
  finishBook(bookId: string): Promise<Book>;
  deleteBook(bookId: string): Promise<void>; // 🔒

  // sessions
  listSessions(kidId?: string): Promise<ReadingSession[]>;
  getSession(id: string): Promise<ReadingSession | null>;
  uploadSession(job: UploadJob): Promise<void>;
  reviewSession(id: string, input: ReviewInput): Promise<ReadingSession>; // 🔒
  getAudioUrl(session: ReadingSession): Promise<string | null>; // 🔒 short-lived
  deleteSession(id: string): Promise<void>; // 🔒
  pruneOldAudio(): Promise<number>; // 🔒

  // rewards
  listRewards(kidId?: string): Promise<Reward[]>;
  saveReward(draft: RewardDraft): Promise<Reward>; // 🔒
  claimReward(id: string): Promise<Reward>;
  fulfillReward(id: string): Promise<Reward>; // 🔒
  deleteReward(id: string): Promise<void>; // 🔒

  // local dev only
  listEmails?(): Promise<EmailPreview[]>;

  /** Subscribe to any data change (for live recalculation across screens). */
  onChange(cb: () => void): () => void;
}

export type Lang = 'en' | 'da';
export type ApprovalMode = 'provisional' | 'strict';
export type ReviewStatus = 'pending' | 'approved' | 'adjusted';
export type BookStatus = 'reading' | 'finished';
export type RewardType = 'books' | 'minutes' | 'streak';
export type RewardStatus = 'active' | 'unlocked' | 'claimed' | 'fulfilled';
export type KidTheme = 'boy' | 'girl' | 'explorer';
export const KID_THEMES: KidTheme[] = ['boy', 'girl', 'explorer'];

export interface Segment {
  startSec: number;
  endSec: number;
}

export interface TranscriptSegment extends Segment {
  text: string;
}

export interface ParentProfile {
  id: string;
  email: string;
  language: Lang;
  pin_hash: string | null;
  approval_mode: ApprovalMode;
  audio_retention_days: number | null;
  created_at: string;
}

export interface AvatarConfig {
  color: string;
  accent: string;
  shape: 'blob' | 'owl' | 'bear';
}

export interface Kid {
  id: string;
  parent_id: string;
  name: string;
  avatar_config: AvatarConfig;
  /** Visual theme: boy = Cyber Forge, girl = Starlight Realm, explorer = Emerald Quest. */
  theme: KidTheme;
  language: Lang;
  daily_goal_minutes: number;
  /** Cached values only — the ledger (computeKidStats) is the source of truth. */
  xp: number;
  level: number;
  current_streak: number;
  longest_streak: number;
  created_at: string;
}

export interface Book {
  id: string;
  kid_id: string;
  parent_id: string;
  title: string;
  status: BookStatus;
  started_at: string;
  finished_at: string | null;
}

export interface ReadingSession {
  id: string;
  kid_id: string;
  parent_id: string;
  book_id: string | null;
  book_title: string;
  audio_storage_path: string | null;
  audio_mime: string | null;
  recorded_seconds: number;
  active_speech_seconds: number;
  silence_segments: Segment[];
  /** Loudness envelope, 2 values per second, 0-255. Drawn by the parent waveform without decoding audio. */
  waveform: number[];
  credited_minutes: number;
  review_status: ReviewStatus;
  parent_note: string | null;
  bonus_stars: number;
  transcript: string | null;
  transcript_segments: TranscriptSegment[] | null;
  word_count: number | null;
  xp_awarded: number;
  created_at: string;
  reviewed_at: string | null;
  audio_pruned_at: string | null;
}

export interface Reward {
  id: string;
  kid_id: string;
  parent_id: string;
  title: string;
  description: string;
  type: RewardType;
  /** books: # books · minutes: total approved minutes · streak: # consecutive days */
  target_value: number;
  /** streak only: approved minutes required per day */
  min_daily_minutes: number | null;
  status: RewardStatus;
  created_at: string;
  claimed_at: string | null;
  fulfilled_at: string | null;
}

export interface EmailPreview {
  id: string;
  to: string;
  subject: string;
  html: string;
  created_at: string;
  session_id: string;
}

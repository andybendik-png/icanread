import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Book, EmailPreview, Kid, ParentProfile, ReadingSession, Reward } from '../domain/types';

export interface RecordingDraft {
  id: string;
  kidId: string;
  bookId: string | null;
  bookTitle: string;
  mime: string;
  startedAt: string;
  recordedSeconds: number;
  activeSeconds: number;
  silenceSegments: { startSec: number; endSec: number }[];
  waveform: number[];
  updatedAt: number;
}

export interface OutboxItem {
  id: string; // session id
  session: ReadingSession;
  blob: Blob;
  attempts: number;
  lastError: string | null;
  createdAt: number;
}

interface AppDB extends DBSchema {
  // Local Dev Mode "backend"
  users: { key: string; value: { id: string; email: string; password_hash: string }; indexes: { email: string } };
  profiles: { key: string; value: ParentProfile };
  kids: { key: string; value: Kid; indexes: { parent: string } };
  books: { key: string; value: Book; indexes: { parent: string } };
  sessions: { key: string; value: ReadingSession; indexes: { parent: string } };
  rewards: { key: string; value: Reward; indexes: { parent: string } };
  audio: { key: string; value: { id: string; blob: Blob; mime: string } };
  emails: { key: string; value: EmailPreview & { parent_id: string } };
  // Device-side offline recording pipeline (used in both modes)
  chunks: { key: [string, number]; value: { recordingId: string; seq: number; blob: Blob }; indexes: { recording: string } };
  drafts: { key: string; value: RecordingDraft };
  outbox: { key: string; value: OutboxItem };
}

let dbPromise: Promise<IDBPDatabase<AppDB>> | null = null;

export function db(): Promise<IDBPDatabase<AppDB>> {
  dbPromise ??= openDB<AppDB>('laesehelt', 1, {
    upgrade(d) {
      d.createObjectStore('users', { keyPath: 'id' }).createIndex('email', 'email', { unique: true });
      d.createObjectStore('profiles', { keyPath: 'id' });
      for (const name of ['kids', 'books', 'sessions', 'rewards'] as const) {
        d.createObjectStore(name, { keyPath: 'id' }).createIndex('parent', 'parent_id');
      }
      d.createObjectStore('audio', { keyPath: 'id' });
      d.createObjectStore('emails', { keyPath: 'id' });
      d.createObjectStore('chunks', { keyPath: ['recordingId', 'seq'] }).createIndex('recording', 'recordingId');
      d.createObjectStore('drafts', { keyPath: 'id' });
      d.createObjectStore('outbox', { keyPath: 'id' });
    },
  });
  return dbPromise;
}

/** Ask the browser not to evict our recordings under storage pressure (best effort). */
export async function requestPersistentStorage(): Promise<void> {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    /* ignore */
  }
}

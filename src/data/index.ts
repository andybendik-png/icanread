import type { DataRepository } from './repository';
import { LocalRepository } from './localRepo';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isLocalMode = !(url && key);

/** Chosen once at boot: Supabase when keys exist, otherwise the full in-browser Local Dev Mode. */
export async function createRepository(): Promise<DataRepository> {
  if (isLocalMode) return new LocalRepository();
  const { SupabaseRepository } = await import('./supabaseRepo');
  return new SupabaseRepository(url!, key!);
}

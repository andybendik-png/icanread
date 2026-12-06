// Supabase Edge Function: process-session
// 1) transcribe the uploaded audio with Groq Whisper (free tier, whisper-large-v3-turbo)
// 2) email the parent via Resend (free tier) in the parent's language
// 3) opportunistically prune old audio per the parent's storage-saver setting
//
// Idempotent: safe to call repeatedly for the same session (client retries, double taps).
// Deploy:  supabase functions deploy process-session
// Secrets: supabase secrets set GROQ_API_KEY=... RESEND_API_KEY=... EMAIL_FROM="ReadQuest <onboarding@resend.dev>" APP_URL=https://your-app.pages.dev

import { createClient } from 'npm:@supabase/supabase-js@2';
import { renderSessionEmail } from '../_shared/emailTemplate.ts';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const GROQ_API_KEY = Deno.env.get('GROQ_API_KEY');
const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY');
const EMAIL_FROM = Deno.env.get('EMAIL_FROM') ?? 'ReadQuest <onboarding@resend.dev>';
const APP_URL = Deno.env.get('APP_URL');
const BUCKET = 'reading-audio';
const GROQ_MODEL = 'whisper-large-v3-turbo';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

interface GroqSegment {
  start: number;
  end: number;
  text: string;
}
interface GroqResponse {
  text: string;
  segments?: GroqSegment[];
  words?: { word: string; start: number; end: number }[];
}

async function transcribe(audio: Blob, filename: string, language: 'en' | 'da'): Promise<GroqResponse> {
  const form = new FormData();
  form.append('file', audio, filename);
  form.append('model', GROQ_MODEL);
  form.append('language', language);
  form.append('response_format', 'verbose_json');
  form.append('timestamp_granularities[]', 'segment');
  form.append('timestamp_granularities[]', 'word');
  form.append('temperature', '0');
  // Gentle prompt nudges Whisper toward children's read-aloud style text.
  form.append('prompt', language === 'da' ? 'Et barn læser højt fra en bog.' : 'A child is reading aloud from a book.');

  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${GROQ_API_KEY}` },
      body: form,
    });
    if (res.ok) return (await res.json()) as GroqResponse;
    // Free-tier rate limits → back off and retry.
    if (res.status === 429 || res.status >= 500) {
      const wait = Number(res.headers.get('retry-after') ?? 2 ** attempt * 2);
      await new Promise((r) => setTimeout(r, Math.min(20, wait) * 1000));
      continue;
    }
    throw new Error(`groq_${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  throw new Error('groq_rate_limited');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) return json({ error: 'unauthorized' }, 401);

  let body: { session_id?: string; app_url?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: 'bad_json' }, 400);
  }
  if (!body.session_id || !/^[0-9a-f-]{36}$/i.test(body.session_id)) return json({ error: 'bad_session_id' }, 400);

  // Ownership check through RLS with the caller's own JWT.
  const userClient = createClient(SUPABASE_URL, ANON_KEY, { global: { headers: { Authorization: authHeader } } });
  const { data: owned, error: ownErr } = await userClient.from('reading_sessions').select('id').eq('id', body.session_id).maybeSingle();
  if (ownErr || !owned) return json({ error: 'not_found' }, 404);

  const admin = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
  const { data: s, error } = await admin.from('reading_sessions').select('*').eq('id', body.session_id).single();
  if (error || !s) return json({ error: 'not_found' }, 404);

  const [{ data: kid }, { data: profile }] = await Promise.all([
    admin.from('kids').select('name, language').eq('id', s.kid_id).single(),
    admin.from('profiles').select('email, language, approval_mode, audio_retention_days').eq('id', s.parent_id).single(),
  ]);
  if (!kid || !profile) return json({ error: 'not_found' }, 404);

  const result: Record<string, unknown> = { session_id: s.id };

  // ---- 1) transcription
  let transcript: string | null = s.transcript;
  if (!s.transcribed_at && s.audio_storage_path) {
    if (!GROQ_API_KEY) {
      result.transcription = 'skipped_no_key';
    } else {
      try {
        const { data: audio, error: dlErr } = await admin.storage.from(BUCKET).download(s.audio_storage_path);
        if (dlErr || !audio) throw new Error(`download_failed: ${dlErr?.message}`);
        const filename = s.audio_storage_path.split('/').pop() ?? 'audio.webm';
        const g = await transcribe(audio, filename, kid.language === 'da' ? 'da' : 'en');
        transcript = (g.text ?? '').trim();
        const segments = (g.segments ?? []).map((x) => ({
          startSec: Math.round(x.start * 10) / 10,
          endSec: Math.round(x.end * 10) / 10,
          text: x.text.trim(),
        }));
        const wordCount = g.words?.length ?? transcript.split(/\s+/).filter(Boolean).length;
        await admin
          .from('reading_sessions')
          .update({ transcript, transcript_segments: segments, word_count: wordCount, transcribed_at: new Date().toISOString() })
          .eq('id', s.id);
        result.transcription = 'ok';
      } catch (e) {
        console.error('transcription failed', e);
        result.transcription = `failed: ${(e as Error).message}`;
      }
    }
  }

  // ---- 2) parent email (atomic claim → never sends twice)
  if (!s.email_sent_at && RESEND_API_KEY) {
    const { data: claimed } = await admin
      .from('reading_sessions')
      .update({ email_sent_at: new Date().toISOString() })
      .eq('id', s.id)
      .is('email_sent_at', null)
      .select('id');
    if (claimed?.length) {
      const appUrl = (APP_URL ?? body.app_url ?? '').replace(/\/$/, '');
      const email = renderSessionEmail({
        lang: profile.language === 'da' ? 'da' : 'en',
        kidName: kid.name,
        bookTitle: s.book_title || '—',
        recordedMinutes: Math.round(s.recorded_seconds / 60),
        activeMinutes: Math.round(s.active_speech_seconds / 60),
        transcriptPreview: transcript ?? '',
        reviewUrl: `${appUrl}/parent/review/${s.id}`,
        approvalMode: profile.approval_mode,
      });
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: EMAIL_FROM, to: [profile.email], subject: email.subject, html: email.html, text: email.text }),
      });
      if (!res.ok) {
        // release the claim so a later retry can send it
        await admin.from('reading_sessions').update({ email_sent_at: null }).eq('id', s.id);
        result.email = `failed_${res.status}`;
        console.error('resend failed', res.status, await res.text());
      } else {
        result.email = 'sent';
      }
    }
  } else if (!RESEND_API_KEY) {
    result.email = 'skipped_no_key';
  }

  // ---- 3) storage saver (keeps transcripts, stats and approved minutes)
  if (profile.audio_retention_days) {
    const cutoff = new Date(Date.now() - profile.audio_retention_days * 86_400_000).toISOString();
    const { data: old } = await admin
      .from('reading_sessions')
      .select('id, audio_storage_path')
      .eq('parent_id', s.parent_id)
      .lt('created_at', cutoff)
      .not('audio_storage_path', 'is', null)
      .limit(100);
    if (old?.length) {
      await admin.storage.from(BUCKET).remove(old.map((o) => o.audio_storage_path as string));
      await admin
        .from('reading_sessions')
        .update({ audio_storage_path: null, audio_pruned_at: new Date().toISOString() })
        .in('id', old.map((o) => o.id));
      result.pruned = old.length;
    }
  }

  return json(result);
});

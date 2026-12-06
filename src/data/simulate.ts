import type { Lang, ReadingSession, Segment, TranscriptSegment } from '../domain/types';

const WORDS: Record<Lang, string[]> = {
  en: 'once upon a time there was a little fox who loved to read books under the big old oak tree every morning the sun came up and the birds sang while the fox turned the pages slowly'.split(' '),
  da: 'der var engang en lille ræv som elskede at læse bøger under det store gamle egetræ hver morgen stod solen op og fuglene sang mens ræven langsomt vendte siderne'.split(' '),
};

/** Turn silence segments into the complementary active (speech) spans. */
export function activeSpans(recordedSeconds: number, silence: Segment[]): Segment[] {
  const out: Segment[] = [];
  let cursor = 0;
  for (const s of [...silence].sort((a, b) => a.startSec - b.startSec)) {
    if (s.startSec > cursor) out.push({ startSec: cursor, endSec: s.startSec });
    cursor = Math.max(cursor, s.endSec);
  }
  if (cursor < recordedSeconds) out.push({ startSec: cursor, endSec: recordedSeconds });
  return out.filter((s) => s.endSec - s.startSec >= 0.5);
}

/**
 * Local Dev Mode stand-in for Groq Whisper. Produces timestamped segments aligned with the
 * VAD speech spans so the review player behaves just like it will with real transcripts.
 */
export function simulateTranscript(session: ReadingSession, lang: Lang): { transcript: string; segments: TranscriptSegment[]; wordCount: number } {
  const words = WORDS[lang];
  const label = lang === 'da' ? '[Simuleret transskription — tilføj Groq-nøgle for rigtig tekst]' : '[Simulated transcript — add a Groq key for real text]';
  const segments: TranscriptSegment[] = [];
  let w = 0;
  for (const span of activeSpans(session.recorded_seconds, session.silence_segments)) {
    for (let t = span.startSec; t < span.endSec; t += 6) {
      const end = Math.min(span.endSec, t + 6);
      const n = Math.max(2, Math.round((end - t) * 2));
      const text = Array.from({ length: n }, () => words[w++ % words.length]).join(' ');
      segments.push({ startSec: Math.round(t * 10) / 10, endSec: Math.round(end * 10) / 10, text: text[0].toUpperCase() + text.slice(1) + '.' });
    }
  }
  if (segments.length) segments[0].text = `${label} ${segments[0].text}`;
  const transcript = segments.map((s) => s.text).join(' ');
  return { transcript, segments, wordCount: transcript.split(/\s+/).filter(Boolean).length };
}

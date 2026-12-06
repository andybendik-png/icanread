/**
 * Parent notification email — shared by the `process-session` Edge Function (Deno) and the
 * browser's Local Dev Mode email preview so both render the exact same email.
 * Dependency-free on purpose.
 */
export type EmailLang = 'en' | 'da';

export interface SessionEmailData {
  lang: EmailLang;
  kidName: string;
  bookTitle: string;
  recordedMinutes: number;
  activeMinutes: number;
  transcriptPreview: string;
  reviewUrl: string;
  approvalMode: 'provisional' | 'strict';
}

const STRINGS = {
  en: {
    subject: (k: string, b: string) => `📚 ${k} just read "${b}"`,
    heading: (k: string) => `${k} finished a reading session!`,
    book: 'Book',
    recorded: 'Recorded time',
    active: 'Detected reading',
    min: 'min',
    transcript: 'Transcript preview',
    noTranscript: 'No transcript available yet.',
    cta: 'Listen & review',
    pinNote: 'You will be asked for your 4-digit parent PIN.',
    provisional: 'Detected reading minutes were credited provisionally. You can adjust them anytime.',
    strict: 'These minutes are waiting for your approval before they count.',
    footer: 'Sent by LæseHelt · ReadQuest',
  },
  da: {
    subject: (k: string, b: string) => `📚 ${k} har lige læst "${b}"`,
    heading: (k: string) => `${k} har afsluttet en læsestund!`,
    book: 'Bog',
    recorded: 'Optaget tid',
    active: 'Registreret læsning',
    min: 'min',
    transcript: 'Uddrag af transskription',
    noTranscript: 'Ingen transskription endnu.',
    cta: 'Lyt & godkend',
    pinNote: 'Du bliver bedt om din 4-cifrede forælder-PIN.',
    provisional: 'De registrerede læseminutter er foreløbigt godskrevet. Du kan justere dem når som helst.',
    strict: 'Minutterne venter på din godkendelse, før de tæller.',
    footer: 'Sendt af LæseHelt · ReadQuest',
  },
} as const;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function renderSessionEmail(d: SessionEmailData): { subject: string; html: string; text: string } {
  const t = STRINGS[d.lang] ?? STRINGS.en;
  const preview = d.transcriptPreview.trim().slice(0, 400);
  const stat = (label: string, value: string, color: string) =>
    `<td style="padding:12px 16px;border-radius:14px;background:${color};text-align:center">
       <div style="font-size:26px;font-weight:900;color:#1f2937">${esc(value)}</div>
       <div style="font-size:12px;font-weight:700;color:#4b5563;text-transform:uppercase;letter-spacing:.04em">${esc(label)}</div>
     </td>`;
  const html = `<!doctype html><html lang="${d.lang}"><body style="margin:0;background:#f4f7fb;font-family:Nunito,Segoe UI,Arial,sans-serif">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
  <table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:24px;border:2px solid #e5e7eb" cellpadding="0" cellspacing="0">
    <tr><td style="padding:28px 28px 8px">
      <div style="font-size:13px;font-weight:800;color:#58cc02;letter-spacing:.08em">LÆSEHELT · READQUEST</div>
      <h1 style="margin:8px 0 4px;font-size:24px;color:#111827">${esc(t.heading(d.kidName))}</h1>
      <p style="margin:0;color:#4b5563;font-size:15px">${esc(t.book)}: <strong>${esc(d.bookTitle)}</strong></p>
    </td></tr>
    <tr><td style="padding:16px 28px"><table role="presentation" width="100%" cellspacing="8"><tr>
      ${stat(t.recorded, `${d.recordedMinutes} ${t.min}`, '#e0f2fe')}
      ${stat(t.active, `${d.activeMinutes} ${t.min}`, '#dcfce7')}
    </tr></table></td></tr>
    <tr><td style="padding:0 28px">
      <div style="font-size:12px;font-weight:800;color:#6b7280;text-transform:uppercase;letter-spacing:.06em">${esc(t.transcript)}</div>
      <p style="margin:6px 0 0;padding:14px;background:#f9fafb;border-radius:12px;color:#374151;font-size:14px;line-height:1.5;font-style:italic">
        ${preview ? `“${esc(preview)}${d.transcriptPreview.length > 400 ? '…' : ''}”` : esc(t.noTranscript)}
      </p>
      <p style="margin:14px 0 0;color:#6b7280;font-size:13px">${esc(d.approvalMode === 'provisional' ? t.provisional : t.strict)}</p>
    </td></tr>
    <tr><td align="center" style="padding:24px 28px 8px">
      <a href="${esc(d.reviewUrl)}" style="display:inline-block;background:#58cc02;color:#fff;font-weight:900;font-size:16px;text-decoration:none;padding:14px 28px;border-radius:16px;border-bottom:4px solid #46a302">${esc(t.cta)}</a>
      <div style="margin-top:8px;color:#9ca3af;font-size:12px">${esc(t.pinNote)}</div>
    </td></tr>
    <tr><td align="center" style="padding:16px;color:#9ca3af;font-size:12px">${esc(t.footer)}</td></tr>
  </table></td></tr></table></body></html>`;
  const text = `${t.heading(d.kidName)}\n${t.book}: ${d.bookTitle}\n${t.recorded}: ${d.recordedMinutes} ${t.min}\n${t.active}: ${d.activeMinutes} ${t.min}\n\n${preview}\n\n${t.cta}: ${d.reviewUrl}`;
  return { subject: t.subject(d.kidName, d.bookTitle), html, text };
}

import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../state/AppContext';
import { Card } from '../../components/ui';
import { Icon } from '../../components/icons';
import type { EmailPreview } from '../../domain/types';

/** Local Dev Mode: shows the exact HTML email the Resend Edge Function would send. */
export function Outbox() {
  const { repo, version } = useApp();
  const { t } = useTranslation();
  const [emails, setEmails] = useState<EmailPreview[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => {
    void repo.listEmails?.().then(setEmails);
  }, [repo, version]);

  return (
    <div className="stack">
      <h2 className="section-title"><Icon.Mail size={22} /> {t('outbox.title')}</h2>
      <p className="muted small">{t('outbox.hint')}</p>
      {emails.length === 0 && <Card className="empty">{t('outbox.empty')}</Card>}
      {emails.map((e) => (
        <Card key={e.id} className="email">
          <button className="email-head" onClick={() => setOpen(open === e.id ? null : e.id)}>
            <strong>{e.subject}</strong>
            <span className="muted small">
              {e.to} · {new Date(e.created_at).toLocaleString()}
            </span>
          </button>
          {open === e.id && <iframe title={e.subject} className="email-frame" sandbox="allow-top-navigation-by-user-activation allow-popups" srcDoc={e.html} />}
        </Card>
      ))}
    </div>
  );
}

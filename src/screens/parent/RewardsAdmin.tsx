import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { useApp } from '../../state/AppContext';
import { Bar, Btn, Card, Modal } from '../../components/ui';
import { Icon } from '../../components/icons';
import { computeRewardProgress } from '../../domain/ledger';
import type { Book, ReadingSession, Reward, RewardType } from '../../domain/types';

export function RewardsAdmin() {
  const { kids, repo, toast, version } = useApp();
  const { t } = useTranslation();
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [ledger, setLedger] = useState<{ sessions: ReadingSession[]; books: Book[] }>({ sessions: [], books: [] });
  const [editing, setEditing] = useState<Partial<Reward> | null>(null);
  const [kidFilter, setKidFilter] = useState<string>('all');

  useEffect(() => {
    void Promise.all([repo.listRewards(), repo.listSessions(), repo.listBooks()]).then(([r, sessions, books]) => {
      setRewards(r);
      setLedger({ sessions, books });
    });
  }, [repo, version]);

  const shown = rewards.filter((r) => kidFilter === 'all' || r.kid_id === kidFilter);

  return (
    <div className="stack">
      <p className="muted small">{t('rewards.approvedOnly')}</p>
      <div className="seg wrap">
        <button className={`seg-opt ${kidFilter === 'all' ? 'on' : ''}`} onClick={() => setKidFilter('all')}>
          <Icon.Star size={16} />
        </button>
        {kids.map((k) => (
          <button key={k.id} className={`seg-opt ${kidFilter === k.id ? 'on' : ''}`} onClick={() => setKidFilter(k.id)}>
            {k.name}
          </button>
        ))}
      </div>
      <div className="reward-list">
        {shown.map((r) => {
          const p = computeRewardProgress(r, ledger.sessions, ledger.books);
          const kid = kids.find((k) => k.id === r.kid_id);
          return (
            <Card key={r.id} className={`reward reward-${p.status}`}>
              <div className="reward-head">
                <strong>{r.title}</strong>
                <span className={`status status-r-${p.status}`}>{t(`rewards.status${p.status}`)}</span>
              </div>
              <span className="muted small">
                {kid?.name} · {t(`rewards.type_${r.type}`)} · {t(`rewards.progress_${r.type}`, { value: Math.min(p.value, p.target), target: p.target, min: r.min_daily_minutes ?? 0 })}
              </span>
              <Bar value={p.ratio} tone={p.met ? 'gold' : 'secondary'} />
              <div className="row">
                {p.status === 'claimed' && (
                  <Btn size="sm" tone="gold" onClick={async () => (await repo.fulfillReward(r.id), toast(t('rewards.fulfilled')))}>
                    <Icon.Chest size={16} /> {t('rewards.markFulfilled')}
                  </Btn>
                )}
                {p.status !== 'fulfilled' && (
                  <Btn size="sm" tone="glass" onClick={() => setEditing(r)}>
                    <Icon.Edit size={16} /> {t('common.edit')}
                  </Btn>
                )}
                <Btn size="sm" tone="glass" onClick={async () => (await repo.deleteReward(r.id), toast(t('common.delete'), 'info'))} aria-label={t('common.delete')}>
                  <Icon.Trash size={16} />
                </Btn>
              </div>
            </Card>
          );
        })}
      </div>
      {kids.length > 0 && (
        <Btn tone="secondary" block onClick={() => setEditing({ kid_id: kidFilter !== 'all' ? kidFilter : kids[0].id, type: 'minutes', target_value: 60 })}>
          <Icon.Plus size={18} /> {t('rewards.new')}
        </Btn>
      )}
      <RewardEditor draft={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

function RewardEditor({ draft, onClose }: { draft: Partial<Reward> | null; onClose: () => void }) {
  const { kids, repo, toast } = useApp();
  const { t } = useTranslation();
  const [d, setD] = useState<Partial<Reward>>({});
  useEffect(() => {
    if (draft) setD({ description: '', min_daily_minutes: 10, ...draft });
  }, [draft]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!d.title?.trim() || !d.kid_id || !d.type) return;
    await repo.saveReward({
      id: d.id,
      kid_id: d.kid_id,
      title: d.title.trim().slice(0, 80),
      description: (d.description ?? '').slice(0, 200),
      type: d.type,
      target_value: Math.max(1, Math.round(d.target_value ?? 1)),
      min_daily_minutes: d.type === 'streak' ? Math.max(1, d.min_daily_minutes ?? 10) : null,
    });
    toast(t('toast.rewardSaved'));
    onClose();
  }

  return (
    <Modal open={!!draft} onClose={onClose} title={d.id ? t('common.edit') : t('rewards.new')}>
      <form className="stack" onSubmit={submit}>
        <div className="seg wrap">
          {kids.map((k) => (
            <button type="button" key={k.id} className={`seg-opt ${d.kid_id === k.id ? 'on' : ''}`} onClick={() => setD({ ...d, kid_id: k.id })}>
              {k.name}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{t('rewards.title')}</span>
          <input value={d.title ?? ''} onChange={(e) => setD({ ...d, title: e.target.value })} placeholder={t('rewards.titlePlaceholder')} required maxLength={80} />
        </label>
        <label className="field">
          <span>{t('rewards.description')}</span>
          <input value={d.description ?? ''} onChange={(e) => setD({ ...d, description: e.target.value })} maxLength={200} />
        </label>
        <div className="seg">
          {(['books', 'minutes', 'streak'] as RewardType[]).map((ty) => (
            <button type="button" key={ty} className={`seg-opt ${d.type === ty ? 'on' : ''}`} onClick={() => setD({ ...d, type: ty, target_value: ty === 'books' ? 3 : ty === 'minutes' ? 120 : 5 })}>
              {t(`rewards.type_${ty}`)}
            </button>
          ))}
        </div>
        <label className="field">
          <span>{t(`rewards.target_${d.type ?? 'minutes'}`)}</span>
          <input type="number" min={1} max={100000} value={d.target_value ?? 1} onChange={(e) => setD({ ...d, target_value: Number(e.target.value) })} />
        </label>
        {d.type === 'streak' && (
          <label className="field">
            <span>{t('rewards.minDaily')}</span>
            <input type="number" min={1} max={600} value={d.min_daily_minutes ?? 10} onChange={(e) => setD({ ...d, min_daily_minutes: Number(e.target.value) })} />
          </label>
        )}
        <Btn type="submit" block size="lg" disabled={!d.title?.trim()}>
          {t('common.save')}
        </Btn>
      </form>
    </Modal>
  );
}

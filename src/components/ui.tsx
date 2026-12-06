import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useId, useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { KidTheme } from '../domain/types';
import { KID_THEMES } from '../domain/types';
import type { SyncStatus } from '../audio/syncQueue';
import { useApp } from '../state/AppContext';
import { Icon } from './icons';

export type Tone = 'primary' | 'secondary' | 'gold' | 'danger' | 'glass' | 'ghost';

/** Tactile game button: a bevelled face on a solid lip — lifts on hover, presses down on tap. */
export function Btn({
  tone = 'primary',
  size = 'md',
  block,
  className = '',
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: 'sm' | 'md' | 'lg' | 'xl'; block?: boolean }) {
  return (
    <button type="button" {...rest} className={`btn btn-${tone} btn-${size} ${block ? 'btn-block' : ''} ${className}`}>
      <span className="btn-face">{children}</span>
    </button>
  );
}

export function Card({ children, className = '', ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} className={`card ${className}`}>
      {children}
    </div>
  );
}

/** Glowing gradient progress ring (SVG). */
export function Ring({ value, size = 176, stroke = 14, gold = false, children }: { value: number; size?: number; stroke?: number; gold?: boolean; children?: ReactNode }) {
  const id = useId().replace(/:/g, '');
  const r = (size - stroke) / 2 - 4;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={`ring ${gold ? 'ring-gold' : ''}`} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <defs>
          <linearGradient id={`g${id}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={gold ? 'var(--gold)' : 'var(--secondary)'} />
            <stop offset="100%" stopColor={gold ? '#fde68a' : 'var(--primary)'} />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--track)" strokeWidth={stroke} fill="none" />
        {/* tick marks */}
        {Array.from({ length: 40 }, (_, i) => {
          const a = (i / 40) * Math.PI * 2;
          const r1 = r + stroke / 2 + 3;
          const r2 = r1 + (i % 5 === 0 ? 4 : 2);
          return (
            <line
              key={i}
              x1={size / 2 + Math.cos(a) * r1}
              y1={size / 2 + Math.sin(a) * r1}
              x2={size / 2 + Math.cos(a) * r2}
              y2={size / 2 + Math.sin(a) * r2}
              stroke="var(--border-strong)"
              strokeWidth={i % 5 === 0 ? 1.5 : 1}
            />
          );
        })}
        <motion.circle
          className="ring-arc"
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={`url(#g${id})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ type: 'spring', stiffness: 60, damping: 16 }}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-center">{children}</div>
    </div>
  );
}

export function Bar({ value, tone = 'primary', height = 12 }: { value: number; tone?: 'primary' | 'gold' | 'secondary'; height?: number }) {
  return (
    <div className="bar" style={{ height }}>
      <motion.div
        className={`bar-fill bar-${tone}`}
        initial={{ width: 0 }}
        animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }}
        transition={{ type: 'spring', stiffness: 80, damping: 18 }}
      />
    </div>
  );
}

export function SyncBadge({ status }: { status: SyncStatus | undefined }) {
  const { t } = useTranslation();
  if (!status) return null;
  return (
    <span className={`sync sync-${status}`} role="status">
      <span className="sync-dot" />
      {t(`sync.${status}`)}
    </span>
  );
}

/** CSS-only Tome for devices without WebGL (keeps the same silhouette & glow). */
export function CssTome({ mode = 'idle', size = 160 }: { mode?: string; size?: number }) {
  return (
    <div className={`css-tome css-tome-${mode}`} style={{ width: size, height: size }}>
      <div className="ct-glow" />
      <div className="ct-ring" />
      <div className="ct-book">
        <i className="ct-l" />
        <i className="ct-r" />
        <b className="ct-core" />
      </div>
    </div>
  );
}

/** DOM confetti in the active theme's colours. */
export function Confetti({ count = 60 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: Math.random() * 100,
        d: 1.8 + Math.random() * 1.6,
        delay: Math.random() * 0.6,
        r: Math.random() * 720 - 360,
        c: ['var(--primary)', 'var(--secondary)', 'var(--gold)', '#ffffff'][i % 4],
      })),
    [count],
  );
  return (
    <div className="confetti" aria-hidden>
      {pieces.map((p, i) => (
        <motion.i
          key={i}
          style={{ left: `${p.x}%`, background: p.c }}
          initial={{ y: -40, rotate: 0, opacity: 1 }}
          animate={{ y: '110vh', rotate: p.r, opacity: [1, 1, 0] }}
          transition={{ duration: p.d, delay: p.delay, ease: 'easeIn' }}
        />
      ))}
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" aria-live="polite">
      <AnimatePresence>
        {toasts.map((t) => (
          <motion.div key={t.id} className={`toast toast-${t.tone}`} initial={{ y: 40, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} exit={{ y: 20, opacity: 0 }}>
            {t.tone === 'good' && <Icon.Sparkle size={18} />}
            {t.text}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function Modal({ open, onClose, children, title }: { open: boolean; onClose: () => void; children: ReactNode; title?: string }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [open, onClose]);
  return (
    <AnimatePresence>
      {open && (
        <motion.div className="modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose}>
          <motion.div
            className="modal"
            role="dialog"
            aria-modal
            aria-label={title}
            initial={{ y: 40, scale: 0.95 }}
            animate={{ y: 0, scale: 1 }}
            exit={{ y: 30, scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 380, damping: 28 }}
            onClick={(e) => e.stopPropagation()}
          >
            {title && <h2 className="modal-title">{title}</h2>}
            {children}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** 4-digit PIN entry with big tactile keys; shakes on error. */
export function PinPad({ onComplete, error, title, subtitle, busy }: { onComplete: (pin: string) => void | Promise<void>; error?: string | null; title?: string; subtitle?: string; busy?: boolean }) {
  const [pin, setPin] = useState('');
  const [shake, setShake] = useState(0);
  useEffect(() => {
    if (error) {
      setShake((s) => s + 1);
      setPin('');
    }
  }, [error]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) press(e.key);
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  function press(d: string) {
    if (busy || pin.length >= 4) return;
    const next = pin + d;
    setPin(next);
    if (next.length === 4) setTimeout(() => void onComplete(next), 120);
  }
  useEffect(() => {
    if (!busy && pin.length === 4 && !error) {
      const t = setTimeout(() => setPin(''), 600);
      return () => clearTimeout(t);
    }
  }, [busy, pin, error]);
  return (
    <div className="pinpad">
      <div className="pin-emblem">
        <Icon.Shield size={34} />
      </div>
      {title && <h2>{title}</h2>}
      {subtitle && <p className="muted">{subtitle}</p>}
      <motion.div key={shake} className="pin-dots" animate={shake ? { x: [0, -14, 14, -10, 10, -4, 0] } : {}} transition={{ duration: 0.45 }}>
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`pin-dot ${i < pin.length ? 'on' : ''}`} />
        ))}
      </motion.div>
      <p className="pin-error" role="alert">
        {error ?? ' '}
      </p>
      <div className="pin-keys">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
          <Btn key={d} tone="glass" size="lg" onClick={() => press(d)} aria-label={d}>
            {d}
          </Btn>
        ))}
        <span />
        <Btn tone="glass" size="lg" onClick={() => press('0')} aria-label="0">
          0
        </Btn>
        <Btn tone="glass" size="lg" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="backspace">
          <Icon.ArrowLeft size={20} />
        </Btn>
      </div>
    </div>
  );
}

export function LangToggle({ value, onChange }: { value: 'en' | 'da'; onChange: (v: 'en' | 'da') => void }) {
  const { t } = useTranslation();
  return (
    <div className="seg" role="radiogroup">
      {(['en', 'da'] as const).map((l) => (
        <button key={l} type="button" role="radio" aria-checked={value === l} className={`seg-opt ${value === l ? 'on' : ''}`} onClick={() => onChange(l)}>
          <span className="lang-code">{l.toUpperCase()}</span> {t(`languages.${l}`)}
        </button>
      ))}
    </div>
  );
}

/** Theme selector cards (parent kid editor + kid's own quick switch). */
export function ThemePicker({ value, onChange, compact }: { value: KidTheme; onChange: (t: KidTheme) => void; compact?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={`theme-picker ${compact ? 'compact' : ''}`} role="radiogroup" aria-label={t('themes.label')}>
      {KID_THEMES.map((th) => (
        <button
          key={th}
          type="button"
          role="radio"
          aria-checked={value === th}
          data-kid-theme={th}
          className={`theme-card ${value === th ? 'on' : ''}`}
          onClick={() => onChange(th)}
          title={t(`themes.${th}.name`)}
        >
          <span className="theme-swatch">
            <i style={{ background: 'var(--primary)' }} />
            <i style={{ background: 'var(--secondary)' }} />
            <i style={{ background: 'var(--gold)' }} />
          </span>
          {!compact && (
            <>
              <strong>{t(`themes.${th}.name`)}</strong>
              <small>{t(`themes.${th}.vibe`)}</small>
            </>
          )}
        </button>
      ))}
    </div>
  );
}

/** Small, non-overlapping "Local Dev Mode" pill rendered in the page footer. */
export function DevFooter() {
  const { repo } = useApp();
  const { t } = useTranslation();
  if (repo.mode !== 'local') return null;
  return (
    <footer className="dev-footer">
      <span className="dev-pill" title={t('common.localModeHint')}>
        <span className="dev-dot" /> {t('common.localMode')}
      </span>
      <span className="muted">{t('common.localModeHint')}</span>
    </footer>
  );
}

/** Rank badge: level number in a shield + rank title. */
export function RankBadge({ level, title }: { level: number; title: string }) {
  const { t } = useTranslation();
  return (
    <div className="rank-badge">
      <span className="rank-shield">
        <Icon.Shield size={34} />
        <b>{level}</b>
      </span>
      <span className="rank-text">
        <small>{t('kid.levelShort', { level })}</small>
        <strong>{title}</strong>
      </span>
    </div>
  );
}

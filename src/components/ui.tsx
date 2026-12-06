import { motion, AnimatePresence } from 'framer-motion';
import { useEffect, useMemo, useState, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { AvatarConfig } from '../domain/types';
import type { SyncStatus } from '../audio/syncQueue';
import { useApp } from '../state/AppContext';

type Tone = 'green' | 'blue' | 'red' | 'yellow' | 'purple' | 'ghost' | 'white';

/** Chunky Duolingo-style button: a solid bottom lip that the face presses down into. */
export function Btn({ tone = 'green', size = 'md', block, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: 'sm' | 'md' | 'lg' | 'xl'; block?: boolean }) {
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

/** Circular progress ring (SVG) with animated stroke. */
export function Ring({ value, size = 168, stroke = 16, color = 'var(--green)', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth={stroke} fill="none" />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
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

export function Bar({ value, color = 'var(--green)', height = 16 }: { value: number; color?: string; height?: number }) {
  return (
    <div className="bar" style={{ height }}>
      <motion.div className="bar-fill" style={{ background: color }} initial={{ width: 0 }} animate={{ width: `${Math.max(0, Math.min(1, value)) * 100}%` }} transition={{ type: 'spring', stiffness: 80, damping: 18 }} />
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

/** CSS-only mascot for devices without WebGL. */
export function CssMascot({ avatar, mood = 'idle', size = 120 }: { avatar: AvatarConfig; mood?: string; size?: number }) {
  return (
    <div className={`css-mascot css-mascot-${mood} css-mascot-${avatar.shape}`} style={{ width: size, height: size, ['--c' as string]: avatar.color, ['--a' as string]: avatar.accent }}>
      <div className="cm-body">
        <div className="cm-eyes">
          <i />
          <i />
        </div>
        <div className="cm-belly" />
      </div>
    </div>
  );
}

/** Lightweight DOM confetti (used alongside / instead of the 3D burst). */
export function Confetti({ count = 60 }: { count?: number }) {
  const pieces = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: Math.random() * 100,
        d: 1.8 + Math.random() * 1.6,
        delay: Math.random() * 0.6,
        r: Math.random() * 720 - 360,
        c: ['#58cc02', '#1cb0f6', '#ff4b4b', '#ffc800', '#ce82ff', '#ff9600'][i % 6],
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
          <Btn key={d} tone="white" size="lg" onClick={() => press(d)} aria-label={d}>
            {d}
          </Btn>
        ))}
        <span />
        <Btn tone="white" size="lg" onClick={() => press('0')} aria-label="0">
          0
        </Btn>
        <Btn tone="white" size="lg" onClick={() => setPin((p) => p.slice(0, -1))} aria-label="backspace">
          ⌫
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
          {l === 'en' ? '🇬🇧' : '🇩🇰'} {t(`languages.${l}`)}
        </button>
      ))}
    </div>
  );
}

export function LocalModeBanner() {
  const { repo } = useApp();
  const { t } = useTranslation();
  if (repo.mode !== 'local') return null;
  return (
    <div className="local-banner" title={t('common.localModeHint')}>
      🧪 {t('common.localMode')}
    </div>
  );
}

export const AVATAR_COLORS = [
  { color: '#58cc02', accent: '#d7ffb8' },
  { color: '#1cb0f6', accent: '#ddf4ff' },
  { color: '#ff4b4b', accent: '#ffdfe0' },
  { color: '#ffc800', accent: '#fff5d3' },
  { color: '#ce82ff', accent: '#f4e5ff' },
  { color: '#ff9600', accent: '#ffe7cc' },
];

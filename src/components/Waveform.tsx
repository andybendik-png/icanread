import { useEffect, useRef, useState } from 'react';
import type { Segment } from '../domain/types';

interface Props {
  levels: number[];
  silence: Segment[];
  duration: number;
  current: number;
  onSeek: (sec: number) => void;
}

/**
 * Silence-aware scrubber. Uses the loudness envelope captured during recording (no audio decode
 * needed, works for hour-long files on old iPads). Speech = green bars, silence = muted bars over a
 * hatched band, so parents spot long gaps at a glance.
 */
export function Waveform({ levels, silence, duration, current, onSeek }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [width, setWidth] = useState(600);
  const dragging = useRef(false);
  const HEIGHT = 120;

  useEffect(() => {
    const el = ref.current?.parentElement;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = width * dpr;
    c.height = HEIGHT * dpr;
    const g = c.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, width, HEIGHT);
    const dur = Math.max(1, duration);
    const x = (sec: number) => (sec / dur) * width;
    const cs = getComputedStyle(c);
    const col = (n: string, fb: string) => cs.getPropertyValue(n).trim() || fb;
    const primary = col('--primary', '#10b981');
    const danger = col('--danger', '#f43f5e');
    const secondary = col('--secondary', '#14b8a6');

    // silence bands
    for (const s of silence) {
      const x0 = x(s.startSec);
      const w = Math.max(2, x(s.endSec) - x0);
      g.fillStyle = 'rgba(244, 63, 94, 0.10)';
      g.fillRect(x0, 0, w, HEIGHT);
      g.save();
      g.beginPath();
      g.rect(x0, 0, w, HEIGHT);
      g.clip();
      g.strokeStyle = 'rgba(244, 63, 94, 0.2)';
      g.lineWidth = 2;
      for (let i = -HEIGHT; i < w; i += 10) {
        g.beginPath();
        g.moveTo(x0 + i, HEIGHT);
        g.lineTo(x0 + i + HEIGHT, 0);
        g.stroke();
      }
      g.restore();
    }

    // bars (resample envelope to ~1 bar per 4px)
    const bars = Math.max(20, Math.floor(width / 4));
    const src = levels.length ? levels : [0];
    const secPerBar = dur / bars;
    for (let i = 0; i < bars; i++) {
      const from = Math.floor((i / bars) * src.length);
      const to = Math.max(from + 1, Math.floor(((i + 1) / bars) * src.length));
      let peak = 0;
      for (let j = from; j < to && j < src.length; j++) peak = Math.max(peak, src[j]);
      const mid = (i + 0.5) * secPerBar;
      const isSilent = silence.some((s) => mid >= s.startSec && mid <= s.endSec);
      const played = mid <= current;
      const h = Math.max(3, (peak / 255) * (HEIGHT - 16));
      g.globalAlpha = played ? 1 : 0.38;
      g.fillStyle = isSilent ? danger : primary;
      const bx = i * (width / bars);
      roundRect(g, bx + 0.5, (HEIGHT - h) / 2, width / bars - 1.5, h, 2);
    }

    g.globalAlpha = 1;

    // playhead
    const px = x(current);
    g.shadowColor = secondary;
    g.shadowBlur = 10;
    g.fillStyle = secondary;
    g.fillRect(px - 1.5, 0, 3, HEIGHT);
    g.beginPath();
    g.arc(px, 6, 6, 0, Math.PI * 2);
    g.fill();
    g.shadowBlur = 0;
  }, [levels, silence, duration, current, width]);

  function seekFrom(clientX: number) {
    const r = ref.current!.getBoundingClientRect();
    onSeek(Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration);
  }

  return (
    <div className="waveform">
      <canvas
        ref={ref}
        style={{ width, height: HEIGHT }}
        role="slider"
        aria-valuemin={0}
        aria-valuemax={Math.round(duration)}
        aria-valuenow={Math.round(current)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight') onSeek(Math.min(duration, current + 5));
          if (e.key === 'ArrowLeft') onSeek(Math.max(0, current - 5));
        }}
        onPointerDown={(e) => {
          dragging.current = true;
          (e.target as HTMLElement).setPointerCapture(e.pointerId);
          seekFrom(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && seekFrom(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
      />
    </div>
  );
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.fill();
}

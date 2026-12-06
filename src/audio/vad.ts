import type { Segment } from '../domain/types';

export interface VadState {
  t: number;
  noiseFloor: number;
  silenceRunStart: number | null;
  segments: Segment[];
  waveform: number[];
  winPeak: number;
  winT: number;
}

export const VAD_CONFIG = {
  /** Gaps shorter than this are normal reading pauses (breaths, page turns) and count as active. */
  minSilenceSec: 1.5,
  /** Absolute minimum RMS treated as speech (Float32 samples, -1..1). */
  minThreshold: 0.012,
  /** Speech must be this many times louder than the adaptive noise floor. */
  floorMultiplier: 2.8,
  waveformWindowSec: 0.5,
} as const;

/**
 * Real-time voice activity detector fed with microphone RMS values.
 * Adaptive noise floor: drops quickly toward quiet rooms, rises slowly so speech doesn't raise it.
 * Time is driven by measured dt so throttled background timers still produce correct durations.
 */
export class VadTracker {
  s: VadState;

  constructor(restore?: VadState) {
    this.s = restore
      ? structuredClone(restore)
      : { t: 0, noiseFloor: 0.008, silenceRunStart: 0, segments: [], waveform: [], winPeak: 0, winT: 0 };
  }

  threshold(): number {
    return Math.max(VAD_CONFIG.minThreshold, this.s.noiseFloor * VAD_CONFIG.floorMultiplier);
  }

  push(rms: number, dt: number): boolean {
    const s = this.s;
    if (!(dt > 0)) return false;
    dt = Math.min(dt, 2); // a frozen tab shouldn't produce giant jumps
    if (rms < s.noiseFloor) s.noiseFloor = s.noiseFloor * 0.85 + rms * 0.15;
    else s.noiseFloor = s.noiseFloor * 0.998 + rms * 0.002;
    s.noiseFloor = Math.max(0.002, s.noiseFloor);

    const speech = rms > this.threshold();
    const start = s.t;
    s.t += dt;

    if (speech) {
      if (s.silenceRunStart !== null) {
        if (start - s.silenceRunStart >= VAD_CONFIG.minSilenceSec) s.segments.push(round({ startSec: s.silenceRunStart, endSec: start }));
        s.silenceRunStart = null;
      }
    } else if (s.silenceRunStart === null) {
      s.silenceRunStart = start;
    }

    s.winPeak = Math.max(s.winPeak, rms);
    s.winT += dt;
    while (s.winT >= VAD_CONFIG.waveformWindowSec) {
      s.waveform.push(Math.min(255, Math.round(Math.sqrt(Math.min(1, s.winPeak / 0.35)) * 255)));
      s.winT -= VAD_CONFIG.waveformWindowSec;
      s.winPeak = 0;
    }
    return speech;
  }

  /** Silence segments including a currently-open trailing run. */
  silenceSegments(): Segment[] {
    const s = this.s;
    const out = [...s.segments];
    if (s.silenceRunStart !== null && s.t - s.silenceRunStart >= VAD_CONFIG.minSilenceSec) out.push(round({ startSec: s.silenceRunStart, endSec: s.t }));
    return out;
  }

  recordedSeconds(): number {
    return this.s.t;
  }

  activeSeconds(): number {
    const silent = this.silenceSegments().reduce((sum, g) => sum + (g.endSec - g.startSec), 0);
    return Math.max(0, this.s.t - silent);
  }
}

function round(seg: Segment): Segment {
  return { startSec: Math.round(seg.startSec * 10) / 10, endSec: Math.round(seg.endSec * 10) / 10 };
}

export function rmsOf(buf: Float32Array): number {
  let sum = 0;
  for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
  return Math.sqrt(sum / buf.length);
}

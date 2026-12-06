import { describe, expect, it } from 'vitest';
import { VadTracker } from './vad';

function feed(v: VadTracker, rms: number, seconds: number) {
  for (let i = 0; i < seconds * 10; i++) v.push(rms, 0.1);
}

describe('VadTracker', () => {
  it('splits speech and long silences, ignoring short pauses', () => {
    const v = new VadTracker();
    feed(v, 0.002, 3); // leading silence 3s
    feed(v, 0.15, 10); // speech
    feed(v, 0.002, 1); // short pause (counts as reading)
    feed(v, 0.15, 5);
    feed(v, 0.002, 6); // long silence
    feed(v, 0.15, 5);
    expect(v.recordedSeconds()).toBeCloseTo(30, 5);
    const segs = v.silenceSegments();
    expect(segs).toHaveLength(2);
    expect(segs[0]).toEqual({ startSec: 0, endSec: 3 });
    expect(segs[1].endSec - segs[1].startSec).toBeCloseTo(6, 1);
    expect(v.activeSeconds()).toBeCloseTo(21, 0);
    expect(v.s.waveform.length).toBe(60);
  });

  it('survives snapshot/restore', () => {
    const v = new VadTracker();
    feed(v, 0.15, 4);
    feed(v, 0.002, 2);
    const r = new VadTracker(JSON.parse(JSON.stringify(v.s)));
    feed(r, 0.15, 2);
    expect(r.silenceSegments()).toHaveLength(1);
    expect(r.recordedSeconds()).toBeCloseTo(8, 5);
  });
});

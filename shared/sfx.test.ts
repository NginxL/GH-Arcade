import { afterEach, describe, expect, it, vi } from 'vitest';
import { installMemoryStorage, installWindow } from './test-utils';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

async function load() {
  installMemoryStorage();
  installWindow();
  return import('./sfx');
}

/** An AudioContext that records the frequency each oscillator starts at. */
function installAudio(): number[] {
  const started: number[] = [];
  const param = () => ({ setValueAtTime: (v: number) => v, exponentialRampToValueAtTime: () => undefined });
  class FakeAudioContext {
    currentTime = 0;
    state = 'running';
    destination = {};
    createOscillator() {
      const frequency = { ...param(), setValueAtTime: (v: number) => void started.push(v) };
      return { type: 'square', frequency, connect: <T>(node: T) => node, start: () => undefined, stop: () => undefined };
    }
    createGain() {
      return { context: this, gain: param(), connect: <T>(node: T) => node };
    }
  }
  vi.stubGlobal('AudioContext', FakeAudioContext);
  return started;
}

/** A scene clock that keeps what was scheduled, to be run by hand. */
function fakeClock() {
  const calls: { at: number; run: () => void }[] = [];
  return { calls, scene: { time: { delayedCall: (at: number, run: () => void) => void calls.push({ at, run }) } } };
}

describe('noteTimes', () => {
  it('spaces the notes one step apart, starting now', async () => {
    const { noteTimes } = await load();
    expect(noteTimes(4, 110)).toEqual([0, 110, 220, 330]);
  });

  it('pushes every note back by the delay', async () => {
    const { noteTimes } = await load();
    expect(noteTimes(3, 70, 250)).toEqual([250, 320, 390]);
  });

  it('is empty for no notes', async () => {
    const { noteTimes } = await load();
    expect(noteTimes(0, 100)).toEqual([]);
    expect(noteTimes(-2, 100)).toEqual([]);
  });
});

describe('playNotes', () => {
  it('schedules one call per note on the scene clock, at the step and delay asked for', async () => {
    const { playNotes } = await load();
    const { calls, scene } = fakeClock();
    playNotes(scene, [392, 523, 659], { stepMs: 70, delayMs: 250 });
    expect(calls.map((c) => c.at)).toEqual([250, 320, 390]);
  });

  it('plays the notes in order when the clock reaches them, and nothing before', async () => {
    const { playNotes, SUCCESS_NOTES } = await load();
    const started = installAudio();
    const { calls, scene } = fakeClock();
    playNotes(scene, SUCCESS_NOTES, { stepMs: 110, duration: 0.18, type: 'triangle', volume: 0.1 });
    expect(started).toEqual([]);
    for (const call of calls) call.run();
    expect(started).toEqual([523, 659, 784, 1047]);
  });

  it('schedules nothing for an empty jingle', async () => {
    const { playNotes } = await load();
    const { calls, scene } = fakeClock();
    playNotes(scene, []);
    expect(calls).toEqual([]);
  });
});

describe('the master volume node', () => {
  it('sends every sound through one node per context, which carries the volume', async () => {
    const gains: { gain: number[]; outputs: unknown[] }[] = [];
    let destination: unknown = null;
    class RecordingContext {
      currentTime = 0;
      state = 'running';
      destination = {};
      constructor() {
        destination = this.destination;
      }
      createOscillator() {
        const p = { setValueAtTime: () => undefined, exponentialRampToValueAtTime: () => undefined };
        return { type: 'square', frequency: p, connect: <T>(node: T) => node, start: () => undefined, stop: () => undefined };
      }
      createBufferSource() {
        return { buffer: null, loop: false, connect: <T>(node: T) => node, start: () => undefined, stop: () => undefined };
      }
      createBuffer(_channels: number, length: number, sampleRate: number) {
        return { sampleRate, getChannelData: () => new Float32Array(length) };
      }
      sampleRate = 8000;
      createGain() {
        const node = { context: this, gain: [] as number[], outputs: [] as unknown[] };
        gains.push(node);
        return {
          context: this,
          gain: { setValueAtTime: (v: number) => void node.gain.push(v), exponentialRampToValueAtTime: () => undefined },
          connect: <T>(next: T) => {
            node.outputs.push(next);
            return next;
          },
        };
      }
    }
    vi.stubGlobal('AudioContext', RecordingContext);
    vi.resetModules();
    const { installMemoryStorage, installWindow } = await import('./test-utils');
    installMemoryStorage({ 'gh-arcade:settings': JSON.stringify({ version: 1, volume: 0.5 }) });
    installWindow();
    const sfx = await import('./sfx');
    sfx.tone({ freq: 440, volume: 0.08 });
    sfx.noise(0.1, 0.1);
    sfx.tone({ freq: 660, volume: 0.08 });
    // One master node, made once, wired to the speakers and set to the volume.
    const masters = gains.filter((g) => g.outputs.includes(destination));
    expect(masters).toHaveLength(1);
    expect(masters[0].gain.every((v) => v === 0.5)).toBe(true);
    // Each voice keeps its own level and goes through the master node, not straight out.
    const voices = gains.filter((g) => g !== masters[0]);
    expect(voices.map((v) => v.gain[0])).toEqual([0.08, 0.1, 0.08]);
    for (const v of voices) expect(v.outputs).toHaveLength(1);
    for (const v of voices) expect(v.outputs[0]).not.toBe(destination);
  });
});

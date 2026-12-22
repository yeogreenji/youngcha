/** 효과음 — 음원 파일 없이 브라우저에서 바로 만들어 냅니다. */
import { readStored, writeStored } from './storage';

let ctx: AudioContext | null = null;
let on = readStored<boolean>('space:sound', true);

export const soundOn = () => on;
export function setSound(next: boolean) {
  on = next;
  writeStored('space:sound', next);
}

function tone(freq: number, at: number, len: number, vol: number, type: OscillatorType = 'sine', to?: number) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(ctx.destination);
  o.start(t);
  o.stop(t + len + 0.02);
}

export type Sfx = 'tap' | 'heave' | 'perfect' | 'rescue' | 'fly' | 'pop' | 'snack';
export function play(name: Sfx) {
  if (!on) return;
  try {
    ctx ??= new AudioContext();
    void ctx.resume();
    if (name === 'tap') tone(620, 0, 0.09, 0.05);
    else if (name === 'heave') tone(210, 0, 0.13, 0.12, 'triangle', 300);
    else if (name === 'perfect') { tone(330, 0, 0.14, 0.13, 'triangle', 520); tone(990, 0.02, 0.16, 0.05); }
    else if (name === 'rescue') [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, i * 0.1, 0.28, 0.09, 'triangle'));
    else if (name === 'fly') tone(180, 0, 1.1, 0.06, 'sine', 760);
    else if (name === 'pop') tone(420, 0, 0.16, 0.09, 'sine', 880);
    else [660, 880, 660, 990].forEach((f, i) => tone(f, i * 0.09, 0.14, 0.07));
  } catch {
    /* 소리를 못 내도 화면은 그대로 동작합니다. */
  }
}

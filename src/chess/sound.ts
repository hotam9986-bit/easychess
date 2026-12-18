let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      audioCtx = new Ctor();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().catch(() => undefined);
  }
  return audioCtx;
}

function tone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.08,
  delay = 0
): void {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(60, freq * 0.6), now + duration);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.01);
}

export type SoundKind = 'move' | 'capture' | 'check' | 'castle' | 'start' | 'win' | 'loss' | 'draw' | 'notify';

export function playChessSound(kind: SoundKind, enabled: boolean): void {
  if (!enabled) return;
  switch (kind) {
    case 'move':
      tone(280, 0.065, 'triangle', 0.08);
      break;
    case 'capture':
      tone(190, 0.095, 'sawtooth', 0.06);
      tone(120, 0.08, 'triangle', 0.07, 0.015);
      break;
    case 'castle':
      tone(270, 0.06, 'triangle', 0.07);
      tone(330, 0.06, 'triangle', 0.07, 0.085);
      break;
    case 'check':
      tone(560, 0.11, 'sine', 0.08);
      tone(420, 0.12, 'triangle', 0.06, 0.07);
      break;
    case 'start':
      tone(392, 0.11, 'sine', 0.06);
      tone(523, 0.14, 'sine', 0.06, 0.09);
      break;
    case 'win':
      tone(440, 0.12, 'sine', 0.06);
      tone(554, 0.12, 'sine', 0.06, 0.1);
      tone(659, 0.22, 'sine', 0.07, 0.2);
      break;
    case 'loss':
      tone(330, 0.15, 'triangle', 0.06);
      tone(247, 0.24, 'triangle', 0.06, 0.14);
      break;
    case 'draw':
      tone(392, 0.14, 'sine', 0.05);
      tone(392, 0.16, 'sine', 0.05, 0.16);
      break;
    case 'notify':
      tone(640, 0.09, 'sine', 0.05);
      break;
  }
}

export type SoundCue = 'seal' | 'achievement';
let enabled = false;
let context: AudioContext | undefined;

export function setAudioEnabled(value: boolean): void {
  enabled = value;
}

export async function playSound(cue: SoundCue): Promise<void> {
  if (!enabled || typeof window === 'undefined') return;
  const Context = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return;
  try {
    context ??= new Context();
    if (context.state === 'suspended') await context.resume();
    if (!enabled || context.state !== 'running') return;
    const at = context.currentTime;
    const voice = (frequency: number, end: number, startDelay: number, duration: number, amplitude: number,
      type: OscillatorType) => {
      const start = at + startDelay;
      const oscillator = context!.createOscillator();
      const envelope = context!.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, start);
      oscillator.frequency.exponentialRampToValueAtTime(end, start + duration);
      envelope.gain.setValueAtTime(0.001, start);
      envelope.gain.exponentialRampToValueAtTime(amplitude, start + 0.006);
      envelope.gain.exponentialRampToValueAtTime(0.001, start + duration);
      oscillator.connect(envelope).connect(context!.destination);
      oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
      oscillator.start(start);
      oscillator.stop(start + duration + 0.008);
    };
    if (cue === 'seal') {
      voice(112, 44, 0, 0.13, 0.20, 'sine');
      voice(228, 72, 0, 0.05, 0.045, 'triangle');
    } else {
      voice(659, 645, 0, 0.23, 0.09, 'triangle');
      voice(988, 971, 0.036, 0.38, 0.09, 'triangle');
      voice(1603, 1580, 0.04, 0.14, 0.024, 'sine');
    }
  } catch {
    // Audio permission and optional browser capabilities never block collection actions.
  }
}

export const playSeal = () => playSound('seal');
export const playAchievement = () => playSound('achievement');

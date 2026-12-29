let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (sharedAudioContext && sharedAudioContext.state !== 'closed') {
    return sharedAudioContext;
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  sharedAudioContext = new AudioCtx();
  return sharedAudioContext;
}

function scheduleChimeTones(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const playTone = (freq: number, startOffset: number, duration: number) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now + startOffset);
    gain.gain.setValueAtTime(0.001, now + startOffset);
    gain.gain.exponentialRampToValueAtTime(0.14, now + startOffset + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now + startOffset);
    osc.stop(now + startOffset + duration);
  };

  playTone(659.25, 0, 0.18); // E5
  playTone(880.0, 0.12, 0.28); // A5
}

/**
 * Plays a short, pleasant kitchen notification chime via Web Audio API.
 * Reuses a single AudioContext and fails silently if audio playback is unavailable or muted.
 */
export function playKitchenChime(isMuted: boolean): void {
  if (isMuted) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    if (ctx.state === 'suspended') {
      void ctx
        .resume()
        .then(() => scheduleChimeTones(ctx))
        .catch(() => {});
      return;
    }

    scheduleChimeTones(ctx);
  } catch {
    // Ignore autoplay or audio context restrictions
  }
}

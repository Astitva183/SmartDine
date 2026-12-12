import { motion } from 'motion/react';

interface VoiceWaveformProps {
  active: boolean;
  /** Real 9-band RMS/frequency amplitudes (0.18..1) from Web Audio AnalyserNode when available */
  levels?: number[];
}

const FALLBACK_BARS = [0.32, 0.58, 0.42, 0.72, 0.48, 0.68, 0.38, 0.54, 0.3];

/**
 * Voice activity visualizer.
 * Renders true microphone frequency energy when Web Audio levels are supplied,
 * or a calm indeterminate listening meter when using Browser Web Speech fallback.
 */
export function VoiceWaveform({ active, levels }: VoiceWaveformProps) {
  if (!active) return null;

  const hasLiveLevels = Array.isArray(levels) && levels.length > 0;

  return (
    <div
      className="flex h-6 items-center justify-center gap-1"
      aria-hidden="true"
      data-testid="voice-waveform"
    >
      {(hasLiveLevels ? levels : FALLBACK_BARS).map((value, idx) =>
        hasLiveLevels ? (
          <span
            key={idx}
            style={{ transform: `scaleY(${Math.max(0.2, Math.min(1, value)).toFixed(2)})` }}
            className="h-5 w-1 origin-center rounded-full bg-[#D97745] transition-transform duration-75"
          />
        ) : (
          <motion.span
            key={idx}
            initial={{ scaleY: 0.28 }}
            animate={{ scaleY: [0.28, value, 0.3] }}
            transition={{
              duration: 0.72,
              repeat: Infinity,
              repeatType: 'mirror',
              delay: idx * 0.05,
              ease: 'easeInOut',
            }}
            className="h-5 w-1 origin-center rounded-full bg-[#D97745]"
          />
        )
      )}
    </div>
  );
}

import { motion } from 'motion/react';

interface VoiceWaveformProps {
  active: boolean;
  /** Real 9-band amplitudes (0.18..1) from the Web Audio AnalyserNode when available */
  levels?: number[];
  /** Bar color class; defaults to turmeric */
  tone?: string;
}

const FALLBACK_BARS = [0.32, 0.58, 0.42, 0.72, 0.48, 0.68, 0.38, 0.54, 0.3];

/**
 * Voice activity meter.
 * Uses true microphone energy when levels are supplied (Sarvam recording),
 * or a calm indeterminate meter for the browser speech fallback.
 */
export function VoiceWaveform({ active, levels, tone = 'bg-turmeric' }: VoiceWaveformProps) {
  if (!active) return null;

  const hasLiveLevels = Array.isArray(levels) && levels.length > 0;

  return (
    <div
      className="flex h-7 items-center justify-center gap-[5px]"
      aria-hidden="true"
      data-testid="voice-waveform"
    >
      {(hasLiveLevels ? levels : FALLBACK_BARS).map((value, idx) =>
        hasLiveLevels ? (
          <span
            key={idx}
            style={{ transform: `scaleY(${Math.max(0.2, Math.min(1, value)).toFixed(2)})` }}
            className={`h-7 w-[5px] origin-center rounded-full transition-transform duration-75 ${tone}`}
          />
        ) : (
          <motion.span
            key={idx}
            initial={{ scaleY: 0.28 }}
            animate={{ scaleY: [0.28, value, 0.3] }}
            transition={{
              duration: 0.8,
              repeat: Infinity,
              repeatType: 'mirror',
              delay: idx * 0.06,
              ease: 'easeInOut',
            }}
            className={`h-7 w-[5px] origin-center rounded-full ${tone}`}
          />
        )
      )}
    </div>
  );
}

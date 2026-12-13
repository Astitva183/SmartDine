import { useCallback, useEffect, useRef, useState } from 'react';

const MAX_SECONDS = 25;
const MIME_CANDIDATES = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  return MIME_CANDIDATES.find((m) => {
    try {
      return MediaRecorder.isTypeSupported(m);
    } catch {
      return false;
    }
  }) ?? '';
}

export type RecorderState = 'idle' | 'recording' | 'unsupported';

/**
 * Tap to start, tap to stop: records the diner's question for Sarvam speech-to-text.
 * Exposes nine live level bars for the waveform. Stops itself after 25 seconds.
 */
export function useRecorder(onAudio: (blob: Blob) => void, onError: (message: string) => void) {
  const supported = typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined';
  const [state, setState] = useState<RecorderState>(supported ? 'idle' : 'unsupported');
  const [levels, setLevels] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const rec = useRef<{ recorder: MediaRecorder; stream: MediaStream; ctx: AudioContext | null; raf: number; timer: number; chunks: BlobPart[]; cancelled: boolean } | null>(null);
  const onAudioRef = useRef(onAudio);
  const onErrorRef = useRef(onError);
  onAudioRef.current = onAudio;
  onErrorRef.current = onError;

  const cleanup = useCallback(() => {
    const r = rec.current;
    if (!r) return;
    cancelAnimationFrame(r.raf);
    clearInterval(r.timer);
    r.stream.getTracks().forEach((t) => t.stop());
    void r.ctx?.close().catch(() => undefined);
    rec.current = null;
    setLevels([]);
    setSeconds(0);
    setState('idle');
  }, []);

  const stop = useCallback((cancel = false) => {
    const r = rec.current;
    if (!r) return;
    r.cancelled = cancel;
    if (r.recorder.state !== 'inactive') r.recorder.stop();
    else cleanup();
  }, [cleanup]);

  const start = useCallback(async () => {
    if (!supported || rec.current) return;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      const name = err instanceof Error ? err.name : '';
      onErrorRef.current(
        name === 'NotAllowedError'
          ? 'Microphone access is blocked. Allow it in the browser, or type your question.'
          : !window.isSecureContext
            ? 'Voice needs a secure (https) page. Type your question instead.'
            : 'No microphone was found. Type your question instead.'
      );
      return;
    }
    const mime = pickMime();
    const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    const chunks: BlobPart[] = [];
    let ctx: AudioContext | null = null;
    let analyser: AnalyserNode | null = null;
    try {
      ctx = new AudioContext();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      ctx.createMediaStreamSource(stream).connect(analyser);
    } catch {
      ctx = null;
    }
    const data = new Uint8Array(analyser?.frequencyBinCount ?? 0);
    const tick = () => {
      if (analyser && rec.current) {
        analyser.getByteFrequencyData(data);
        const bands = Array.from({ length: 9 }, (_, i) => {
          const v = data[Math.min(data.length - 1, 1 + i * 2)] / 255;
          return Math.max(0.18, Math.min(1, v * 1.4));
        });
        setLevels(bands);
        rec.current.raf = requestAnimationFrame(tick);
      }
    };
    const startedAt = Date.now();
    rec.current = { recorder, stream, ctx, raf: 0, chunks, cancelled: false, timer: 0 };
    rec.current.timer = window.setInterval(() => {
      const s = Math.floor((Date.now() - startedAt) / 1000);
      setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onstop = () => {
      const cancelled = rec.current?.cancelled;
      const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
      cleanup();
      if (cancelled) return;
      if (blob.size < 1200) {
        onErrorRef.current('That was too short to hear. Tap the mic, speak, then tap again.');
        return;
      }
      onAudioRef.current(blob);
    };
    recorder.start(250);
    setState('recording');
    rec.current.raf = requestAnimationFrame(tick);
  }, [supported, cleanup, stop]);

  useEffect(() => () => stop(true), [stop]);

  return { state, levels, seconds, start, stop };
}

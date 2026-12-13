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
  const startingRef = useRef(false);
  const mountedRef = useRef(true);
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
    if (mountedRef.current) {
      setLevels([]);
      setSeconds(0);
      setState('idle');
    }
  }, []);

  const stop = useCallback((cancel = false) => {
    const r = rec.current;
    if (!r) return;
    r.cancelled = cancel;
    if (r.recorder.state !== 'inactive') r.recorder.stop();
    else cleanup();
  }, [cleanup]);

  const start = useCallback(async () => {
    if (!supported || rec.current || startingRef.current) return;
    startingRef.current = true;
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (err) {
      startingRef.current = false;
      if (!mountedRef.current) return;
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

    if (!mountedRef.current) {
      startingRef.current = false;
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    const mime = pickMime();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      startingRef.current = false;
      stream.getTracks().forEach((t) => t.stop());
      onErrorRef.current('Voice recording is not supported in this browser. Type your question instead.');
      return;
    }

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
      if (analyser && rec.current && mountedRef.current) {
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
      if (mountedRef.current) setSeconds(s);
      if (s >= MAX_SECONDS) stop();
    }, 250);
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    recorder.onerror = () => {
      cleanup();
      if (mountedRef.current) {
        onErrorRef.current('Recording stopped unexpectedly. Please try again.');
      }
    };
    recorder.onstop = () => {
      const cancelled = rec.current?.cancelled;
      const blob = new Blob(chunks, { type: recorder.mimeType || mime || 'audio/webm' });
      cleanup();
      if (cancelled || !mountedRef.current) return;
      if (blob.size < 1200) {
        onErrorRef.current('That was too short to hear. Tap the mic, speak, then tap again.');
        return;
      }
      onAudioRef.current(blob);
    };
    try {
      recorder.start(250);
      startingRef.current = false;
      setState('recording');
      rec.current.raf = requestAnimationFrame(tick);
    } catch {
      startingRef.current = false;
      cleanup();
      onErrorRef.current('Could not start microphone recording. Type your question instead.');
    }
  }, [supported, cleanup, stop]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stop(true);
    };
  }, [stop]);

  return { state, levels, seconds, start, stop };
}

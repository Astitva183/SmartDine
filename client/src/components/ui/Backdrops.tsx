import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';

/**
 * Full-screen canvas backdrops, one per screen:
 * - KolamBackdrop (home): a rice-flour kolam that draws itself, turns with scroll,
 *   and glows turmeric around the pointer, with a sonar pulse running through it.
 * - KitchenSteamBackdrop (chef): steam rising off the line, chalk dust drifting.
 * - VoiceBackdrop (waiter): order words floating up; while listening, rings ripple
 *   out of the mic with the real voice level and light the words they pass.
 *
 * All of them sit behind the page (fixed, -z-10, pointer-events none), cap the pixel
 * ratio, pause while the tab is hidden, and draw one still frame for reduced motion.
 */

type Scene = {
  resize: (w: number, h: number) => void;
  draw: (t: number, dt: number) => void;
  dispose?: () => void;
};

function useCanvasScene(
  makeScene: (ctx: CanvasRenderingContext2D, getDpr: () => number, canvas: HTMLCanvasElement) => Scene,
  animate: boolean,
  /** Fill the parent element instead of the window, and pause while it is off screen */
  contained = false
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    let dpr = 1;
    const scene = makeScene(ctx, () => dpr, canvas);
    let onScreen = true;
    let raf = 0;
    const start = performance.now();
    let last = start;

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const box = contained ? canvas.parentElement?.getBoundingClientRect() : null;
      const w = box ? Math.max(1, Math.round(box.width)) : window.innerWidth;
      const h = box ? Math.max(1, Math.round(box.height)) : window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      scene.resize(w, h);
      if (!animate) scene.draw(60, 0);
    };

    const frame = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      scene.draw((now - start) / 1000, dt);
      raf = requestAnimationFrame(frame);
    };

    const onVisibility = () => {
      cancelAnimationFrame(raf);
      if (animate && onScreen && document.visibilityState === 'visible') {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    };

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', onVisibility);
    if (animate) raf = requestAnimationFrame(frame);

    // Section canvases follow their section's size and sleep while scrolled away
    let ro: ResizeObserver | null = null;
    let io: IntersectionObserver | null = null;
    if (contained && canvas.parentElement) {
      ro = new ResizeObserver(() => resize());
      ro.observe(canvas.parentElement);
      io = new IntersectionObserver(([entry]) => {
        onScreen = entry.isIntersecting;
        onVisibility();
      });
      io.observe(canvas.parentElement);
    }

    return () => {
      ro?.disconnect();
      io?.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      document.removeEventListener('visibilitychange', onVisibility);
      scene.dispose?.();
    };
    // makeScene is defined per component and reads live values through refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [animate, contained]);

  return canvasRef;
}

const CANVAS_CLASS = 'pointer-events-none fixed inset-0 -z-10 h-full w-full';
const SECTION_CANVAS_CLASS = 'pointer-events-none absolute inset-0 -z-10 h-full w-full';

/** Smoothed cursor for canvas scenes: position, whether it is on the page, and how fast it moves. */
function trackPointer() {
  const p = { x: -9999, y: -9999, tx: -9999, ty: -9999, on: false, presence: 0, speed: 0 };
  const onMove = (e: PointerEvent) => {
    p.tx = e.clientX;
    p.ty = e.clientY;
    if (!p.on) {
      p.x = p.tx;
      p.y = p.ty;
    }
    p.on = true;
  };
  const onLeave = () => {
    p.on = false;
  };
  window.addEventListener('pointermove', onMove, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);
  return {
    p,
    step(dt: number) {
      const k = 1 - Math.exp(-(dt || 0.016) * 12);
      const ox = p.x;
      const oy = p.y;
      p.x += (p.tx - p.x) * k;
      p.y += (p.ty - p.y) * k;
      const v = Math.hypot(p.x - ox, p.y - oy) / Math.max(dt || 0.016, 0.001);
      p.speed += (v - p.speed) * Math.min(1, (dt || 0.016) * 8);
      p.presence += ((p.on ? 1 : 0) - p.presence) * Math.min(1, (dt || 0.016) * 4);
    },
    dispose() {
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
    },
  };
}

/* ------------------------------------------------------------------ */
/* Home: kolam                                                         */
/* ------------------------------------------------------------------ */

export function KolamBackdrop({
  tone = 'light',
  contained = false,
  focus = 0.4,
}: {
  /** light: ink lines for steel pages. dark: chalk lines for chalkboard sections */
  tone?: 'light' | 'dark';
  /** Draw inside the parent section (which needs relative + isolate) instead of the whole window */
  contained?: boolean;
  /** Where the pattern's centre sits, as a fraction of the height */
  focus?: number;
} = {}) {
  const reduceMotion = Boolean(useReducedMotion());
  const dark = tone === 'dark';

  const ref = useCanvasScene((ctx, getDpr, canvas) => {
    const S = 58; // dot spacing
    const BAND = S * 1.5; // reveal rings are built in distance bands
    const DIAMOND_LEN = 150;
    const RING_LEN = 2 * Math.PI * S;

    let w = 0;
    let h = 0;
    let R = 0;
    let bands: { lines: Path2D; rings: Path2D; dots: Path2D; d0: number }[] = [];

    const pointer = { x: 0, y: 0, tx: 0, ty: 0, on: false, glow: 0 };
    const onMove = (e: PointerEvent) => {
      pointer.tx = e.clientX;
      pointer.ty = e.clientY;
      if (!pointer.on) {
        pointer.x = e.clientX;
        pointer.y = e.clientY;
      }
      pointer.on = true;
    };
    const onLeave = () => {
      pointer.on = false;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);

    const build = () => {
      R = Math.hypot(w, h) * 0.62 + S * 2;
      const n = Math.ceil(R / S);
      bands = Array.from({ length: Math.ceil(R / BAND) + 1 }, (_, i) => ({
        lines: new Path2D(),
        rings: new Path2D(),
        dots: new Path2D(),
        d0: i * BAND,
      }));
      const r = S / 2;
      const c = r * 0.82;
      for (let i = -n; i <= n; i++) {
        for (let j = -n; j <= n; j++) {
          const x = i * S;
          const y = j * S;
          const d = Math.hypot(x, y);
          if (d > R) continue;
          const b = bands[Math.floor(d / BAND)];
          // Rounded diamond around each dot; neighbours touch tip to tip, forming the lattice.
          b.lines.moveTo(x, y - r);
          b.lines.quadraticCurveTo(x + c, y - c, x + r, y);
          b.lines.quadraticCurveTo(x + c, y + c, x, y + r);
          b.lines.quadraticCurveTo(x - c, y + c, x - r, y);
          b.lines.quadraticCurveTo(x - c, y - c, x, y - r);
          if (((i + j) & 1) === 0) {
            b.rings.moveTo(x + r * 0.48, y);
            b.rings.arc(x, y, r * 0.48, 0, Math.PI * 2);
          }
          if (i % 3 === 0 && j % 3 === 0) {
            b.rings.moveTo(x + S, y);
            b.rings.arc(x, y, S, 0, Math.PI * 2);
          }
          b.dots.moveTo(x + 1.7, y);
          b.dots.arc(x, y, 1.7, 0, Math.PI * 2);
        }
      }
    };

    const BASE = dark ? 'rgba(238, 242, 234, 0.075)' : 'rgba(15, 42, 29, 0.085)';
    const GLOW = dark ? ['rgba(255, 196, 40, ', 'rgba(244, 180, 0, '] : ['rgba(212, 150, 0, ', 'rgba(232, 168, 0, '];

    return {
      resize(nw, nh) {
        w = nw;
        h = nh;
        build();
      },
      draw(t, dt) {
        const dpr = getDpr();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        // Smooth the pointer and fade the torch in and out
        const k = 1 - Math.pow(0.0015, dt || 1);
        pointer.x += (pointer.tx - pointer.x) * k;
        pointer.y += (pointer.ty - pointer.y) * k;
        pointer.glow += ((pointer.on && !reduceMotion ? 1 : 0) - pointer.glow) * Math.min(1, (dt || 1) * 3);

        // In a section the pointer is measured from the section's corner, and the
        // pattern turns as the section scrolls past rather than with the page
        const box = contained ? canvas.getBoundingClientRect() : null;
        const ox = box ? box.left : 0;
        const oy = box ? box.top : 0;
        const lx = pointer.x - ox;
        const ly = pointer.y - oy;
        const scroll = box ? -box.top : window.scrollY;
        const angle = reduceMotion ? 0.12 : t * 0.01 + scroll * 0.0005;
        const px = pointer.on ? (lx / w - 0.5) * -18 : 0;
        const py = pointer.on ? (ly / h - 0.5) * -18 : 0;
        const cx = w / 2 + px;
        const cy = h * focus + py - (box ? 0 : scroll * 0.15);

        ctx.translate(cx, cy);
        ctx.rotate(angle);

        // Pointer position in pattern space for the turmeric torch
        let style: string | CanvasGradient = BASE;
        if (pointer.glow > 0.01) {
          const dx = lx - cx;
          const dy = ly - cy;
          const cos = Math.cos(-angle);
          const sin = Math.sin(-angle);
          const gx = dx * cos - dy * sin;
          const gy = dx * sin + dy * cos;
          const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, 280);
          g.addColorStop(0, `${GLOW[0]}${(dark ? 0.7 : 0.85) * pointer.glow})`);
          g.addColorStop(0.4, `${GLOW[1]}${(dark ? 0.26 : 0.32) * pointer.glow})`);
          g.addColorStop(1, BASE);
          style = g;
        }

        const reveal = reduceMotion ? Infinity : t * 420;
        const pulse = reduceMotion ? -1 : ((t % 8) / 8) * R * 1.15;

        ctx.lineWidth = 1.25;
        ctx.lineCap = 'round';
        for (const b of bands) {
          if (b.d0 > reveal) break;
          const p = Math.min(1, (reveal - b.d0) / (BAND * 3));
          ctx.globalAlpha = p;
          ctx.strokeStyle = style;
          ctx.fillStyle = style;
          ctx.setLineDash(p < 1 ? [DIAMOND_LEN * p, 4000] : []);
          ctx.stroke(b.lines);
          ctx.setLineDash(p < 1 ? [RING_LEN * p, 4000] : []);
          ctx.stroke(b.rings);
          ctx.fill(b.dots);

          // Sonar pulse: a turmeric wave travelling out through the pattern
          const dist = Math.abs(b.d0 + BAND / 2 - pulse);
          if (p === 1 && dist < BAND * 2) {
            const a = (1 - dist / (BAND * 2)) * 0.28 * (1 - pulse / (R * 1.15));
            ctx.globalAlpha = 1;
            ctx.strokeStyle = `rgba(222, 160, 0, ${a})`;
            ctx.lineWidth = 1.8;
            ctx.stroke(b.lines);
            ctx.lineWidth = 1.25;
          }
        }
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
      },
      dispose() {
        window.removeEventListener('pointermove', onMove);
        document.documentElement.removeEventListener('pointerleave', onLeave);
      },
    };
  }, !reduceMotion, contained);

  return <canvas ref={ref} aria-hidden="true" className={contained ? SECTION_CANVAS_CLASS : CANVAS_CLASS} />;
}

/* ------------------------------------------------------------------ */
/* Kitchen: steam and chalk dust                                       */
/* ------------------------------------------------------------------ */

export function KitchenSteamBackdrop() {
  const reduceMotion = Boolean(useReducedMotion());

  const ref = useCanvasScene((ctx, getDpr) => {
    let w = 0;
    let h = 0;

    // Soft puff sprite, drawn once
    const sprite = document.createElement('canvas');
    sprite.width = sprite.height = 128;
    const sctx = sprite.getContext('2d');
    if (sctx) {
      const g = sctx.createRadialGradient(64, 64, 0, 64, 64, 64);
      g.addColorStop(0, 'rgba(236, 240, 232, 1)');
      g.addColorStop(0.45, 'rgba(236, 240, 232, 0.45)');
      g.addColorStop(1, 'rgba(236, 240, 232, 0)');
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 128, 128);
    }

    const cursor = trackPointer();
    type Puff = { x: number; y: number; r: number; vy: number; life: number; max: number; seed: number; ox?: number; oy?: number };
    type Mote = { x: number; y: number; vx: number; vy: number; s: number; a: number; seed: number };
    let puffs: Puff[] = [];
    let motes: Mote[] = [];

    const spawnPuff = (p: Partial<Puff> = {}): Puff => ({
      x: Math.random() * w,
      y: h + 60,
      r: 50 + Math.random() * 70,
      vy: 16 + Math.random() * 22,
      life: 0,
      max: 9 + Math.random() * 7,
      seed: Math.random() * 100,
      ...p,
    });

    return {
      resize(nw, nh) {
        w = nw;
        h = nh;
        const puffCount = Math.round(Math.min(22, Math.max(10, w / 70)));
        puffs = Array.from({ length: puffCount }, () => {
          const p = spawnPuff();
          // Start mid-flight so the screen isn't empty on load
          p.life = Math.random() * p.max;
          p.y = h + 60 - p.vy * p.life;
          return p;
        });
        motes = Array.from({ length: Math.round((w * h) / 16000) }, () => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 6,
          vy: -2 - Math.random() * 5,
          s: 0.6 + Math.random() * 1.6,
          a: 0.08 + Math.random() * 0.22,
          seed: Math.random() * 100,
        }));
      },
      draw(t, dt) {
        const dpr = getDpr();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        cursor.step(dt);
        const cp = cursor.p;

        // Heat lamp: a warm pool of light where the cursor is
        if (cp.presence > 0.01) {
          const lamp = ctx.createRadialGradient(cp.x, cp.y, 0, cp.x, cp.y, 320);
          lamp.addColorStop(0, `rgba(255, 184, 80, ${0.3 * cp.presence})`);
          lamp.addColorStop(0.45, `rgba(255, 160, 60, ${0.11 * cp.presence})`);
          lamp.addColorStop(1, 'rgba(255, 160, 60, 0)');
          ctx.fillStyle = lamp;
          ctx.fillRect(cp.x - 320, cp.y - 320, 640, 640);
        }

        // Steam, parting around the cursor
        for (let i = 0; i < puffs.length; i++) {
          const p = puffs[i];
          p.life += dt;
          p.y -= p.vy * dt;
          if (p.life > p.max) {
            puffs[i] = spawnPuff();
            continue;
          }
          const lifeT = p.life / p.max;
          const sway = Math.sin(t * 0.5 + p.seed) * 26 * lifeT + Math.sin(t * 0.21 + p.seed * 2) * 14;
          const size = p.r * (1 + lifeT * 1.8);
          let tx = 0;
          let ty = 0;
          if (cp.presence > 0.01) {
            const dx = p.x + sway - cp.x;
            const dy = p.y - cp.y;
            const d = Math.hypot(dx, dy) || 1;
            const reach = 120 + size * 0.6;
            if (d < reach) {
              const push = (1 - d / reach) ** 2 * 140 * cp.presence;
              tx = (dx / d) * push;
              ty = (dy / d) * push;
            }
          }
          p.ox = (p.ox ?? 0) + (tx - (p.ox ?? 0)) * Math.min(1, dt * 5);
          p.oy = (p.oy ?? 0) + (ty - (p.oy ?? 0)) * Math.min(1, dt * 5);
          ctx.globalAlpha = Math.sin(Math.PI * lifeT) * 0.11;
          ctx.drawImage(sprite, p.x + sway + p.ox - size, p.y + p.oy - size, size * 2, size * 2);
        }

        // Chalk dust
        ctx.fillStyle = 'rgb(236, 240, 232)';
        for (const m of motes) {
          // Dust swirls around the cursor like air over a hot pan
          let swirlX = 0;
          let swirlY = 0;
          if (cp.presence > 0.01) {
            const dx = m.x - cp.x;
            const dy = m.y - cp.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d < 180) {
              const f = (1 - d / 180) * 120 * cp.presence;
              swirlX = (-dy / d) * f + (dx / d) * f * 0.25;
              swirlY = (dx / d) * f + (dy / d) * f * 0.25;
            }
          }
          m.x += (m.vx + Math.sin(t * 0.7 + m.seed) * 4 + swirlX) * dt;
          m.y += (m.vy + swirlY) * dt;
          if (m.y < -4) m.y = h + 4;
          if (m.x < -4) m.x = w + 4;
          if (m.x > w + 4) m.x = -4;
          ctx.globalAlpha = m.a * (0.55 + 0.45 * Math.sin(t * 1.3 + m.seed));
          ctx.fillRect(m.x, m.y, m.s, m.s);
        }
        ctx.globalAlpha = 1;
      },
      dispose() {
        cursor.dispose();
      },
    };
  }, !reduceMotion);

  return <canvas ref={ref} aria-hidden="true" className={CANVAS_CLASS} />;
}

/* ------------------------------------------------------------------ */
/* Waiter: floating order words and voice ripples                     */
/* ------------------------------------------------------------------ */

const ORDER_WORDS: { text: string; lang: 'kn' | 'hi' | 'en' }[] = [
  { text: 'ondu', lang: 'en' },
  { text: 'eradu', lang: 'en' },
  { text: 'mooru', lang: 'en' },
  { text: 'ಒಂದು', lang: 'kn' },
  { text: 'ಎರಡು', lang: 'kn' },
  { text: 'ಮಸಾಲೆ ದೋಸೆ', lang: 'kn' },
  { text: 'ಈರುಳ್ಳಿ ಬೇಡ', lang: 'kn' },
  { text: 'ಕಾಫಿ', lang: 'kn' },
  { text: 'दो चाय', lang: 'hi' },
  { text: 'एक', lang: 'hi' },
  { text: 'चीनी कम', lang: 'hi' },
  { text: 'बिना प्याज़', lang: 'hi' },
  { text: 'masala dose', lang: 'en' },
  { text: 'no onion', lang: 'en' },
  { text: 'sugar kam', lang: 'en' },
  { text: 'idli', lang: 'en' },
  { text: 'medu vada', lang: 'en' },
  { text: 'extra chutney', lang: 'en' },
  { text: 'less spicy', lang: 'en' },
  { text: 'jain', lang: 'en' },
  { text: 'kesari bath', lang: 'en' },
  { text: 'aur do chai', lang: 'en' },
];

const FONT_FOR = {
  kn: '"Anek Kannada", "Anek Latin", sans-serif',
  hi: '"Anek Latin", "Noto Sans Devanagari", sans-serif',
  en: '"Anek Latin", sans-serif',
};

export type VoiceBackdropMode = 'idle' | 'listening' | 'thinking';

export function VoiceBackdrop({
  mode,
  level = 0,
  subscribeLevel,
}: {
  mode: VoiceBackdropMode;
  level?: number;
  subscribeLevel?: (listener: (avg: number) => void) => () => void;
}) {
  const reduceMotion = Boolean(useReducedMotion());
  const live = useRef({ mode, level });
  live.current.mode = mode;
  if (!subscribeLevel) {
    live.current.level = level;
  }

  useEffect(() => {
    if (!subscribeLevel) return;
    return subscribeLevel((avg) => {
      live.current.level = avg;
    });
  }, [subscribeLevel]);

  const ref = useCanvasScene((ctx, getDpr) => {
    let w = 0;
    let h = 0;
    const origin = { x: 0, y: 0 };
    let disposed = false;

    const locateMic = () => {
      const el = document.querySelector('[data-mic-origin]');
      if (el) {
        const rect = el.getBoundingClientRect();
        origin.x = rect.left + rect.width / 2;
        origin.y = rect.top + rect.height / 2;
      } else {
        origin.x = w / 2;
        origin.y = h - 140;
      }
    };

    const cursor = trackPointer();
    type Word = { x: number; y: number; vy: number; size: number; a: number; i: number; seed: number; glow: number; ox: number; oy: number };
    type Ripple = { x: number; y: number; r: number; a: number };
    let ripples: Ripple[] = [];
    let nextRippleAt = 0;
    type Ring = { r: number; strength: number; dir: 1 | -1; color: 'turmeric' | 'leaf' };
    let words: Word[] = [];
    let rings: Ring[] = [];
    let nextRingAt = 0;
    let lastMode: VoiceBackdropMode = 'idle';

    // Text is shaped once per word and colour into small sprites; every frame
    // then only scales and places images. (fillText per frame cost ~40% CPU.)
    const SPRITE_PX = 48;
    type Sprite = { img: HTMLCanvasElement; w: number; h: number };
    const COLORS = { ink: 'rgb(15, 42, 29)', turmeric: 'rgb(184, 122, 0)', leaf: 'rgb(30, 122, 70)' };
    let sprites: Record<keyof typeof COLORS, Sprite[]> = { ink: [], turmeric: [], leaf: [] };
    const buildSprites = () => {
      const scale = 2; // crisp when scaled up on glow and on retina screens
      const next = { ink: [], turmeric: [], leaf: [] } as typeof sprites;
      for (const key of Object.keys(COLORS) as (keyof typeof COLORS)[]) {
        for (const word of ORDER_WORDS) {
          const img = document.createElement('canvas');
          const c = img.getContext('2d');
          if (!c) continue;
          const font = `600 ${SPRITE_PX}px ${FONT_FOR[word.lang]}`;
          c.font = font;
          const tw = Math.ceil(c.measureText(word.text).width) + 8;
          const th = Math.ceil(SPRITE_PX * 1.5);
          img.width = tw * scale;
          img.height = th * scale;
          c.scale(scale, scale);
          c.font = font;
          c.textAlign = 'center';
          c.textBaseline = 'middle';
          c.fillStyle = COLORS[key];
          c.fillText(word.text, tw / 2, th / 2);
          next[key].push({ img, w: tw, h: th });
        }
      }
      sprites = next;
    };
    buildSprites();
    // Rebuild once the webfonts arrive so the sprites use Anek, not the fallback
    void document.fonts?.ready.then(() => {
      if (!disposed) buildSprites();
    });
    const onScroll = () => locateMic();
    window.addEventListener('scroll', onScroll, { passive: true });

    return {
      resize(nw, nh) {
        w = nw;
        h = nh;
        locateMic();
        const count = Math.round(Math.min(30, Math.max(14, (w * h) / 42000)));
        words = Array.from({ length: count }, (_, k) => ({
          x: Math.random() * w,
          y: Math.random() * h,
          vy: 7 + Math.random() * 9,
          size: 15 + Math.random() * 22,
          a: 0.06 + Math.random() * 0.06,
          i: k % ORDER_WORDS.length,
          seed: Math.random() * 100,
          glow: 0,
          ox: 0,
          oy: 0,
        }));
      },
      draw(t, dt) {
        const dpr = getDpr();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        const { mode: m, level: lv } = live.current;
        const maxR = Math.hypot(w, h);
        if (m !== lastMode) {
          // Re-measure mic button origin and react straight away on mode transitions
          locateMic();
          nextRingAt = t;
          lastMode = m;
        }

        // Spawn rings: voice ripples out, "thinking" gathers in, idle breathes rarely
        if (!reduceMotion && t >= nextRingAt) {
          if (m === 'listening') {
            rings.push({ r: 40, strength: 0.35 + Math.min(1, lv * 1.6), dir: 1, color: 'turmeric' });
            nextRingAt = t + Math.max(0.16, 0.5 - lv * 0.6);
          } else if (m === 'thinking') {
            rings.push({ r: Math.min(maxR, 420), strength: 0.7, dir: -1, color: 'leaf' });
            nextRingAt = t + 0.45;
          } else {
            rings.push({ r: 40, strength: 0.16, dir: 1, color: 'turmeric' });
            nextRingAt = t + 5.5;
          }
        }

        ctx.lineCap = 'round';
        rings = rings.filter((ring) => {
          ring.r += ring.dir * (ring.dir > 0 ? 300 : 360) * dt;
          if (ring.dir > 0 && ring.r > maxR) return false;
          if (ring.dir < 0 && ring.r < 46) return false;
          const fade = ring.dir > 0 ? 1 - ring.r / maxR : Math.min(1, (ring.r - 46) / 160);
          const a = ring.strength * fade * 0.55;
          ctx.strokeStyle = ring.color === 'leaf' ? `rgba(30, 122, 70, ${a})` : `rgba(222, 160, 0, ${a})`;
          ctx.lineWidth = 1.5 + ring.strength * 5 * fade;
          ctx.beginPath();
          ctx.arc(origin.x, origin.y, ring.r, 0, Math.PI * 2);
          ctx.stroke();
          return true;
        });

        cursor.step(dt);
        const cp = cursor.p;

        // The cursor carries a soft turmeric halo and leaves ripples when it moves fast
        if (cp.presence > 0.01) {
          const halo = ctx.createRadialGradient(cp.x, cp.y, 0, cp.x, cp.y, 170);
          halo.addColorStop(0, `rgba(244, 180, 0, ${0.2 * cp.presence})`);
          halo.addColorStop(1, 'rgba(244, 180, 0, 0)');
          ctx.fillStyle = halo;
          ctx.fillRect(cp.x - 170, cp.y - 170, 340, 340);
          if (!reduceMotion && cp.speed > 260 && t >= nextRippleAt) {
            ripples.push({ x: cp.x, y: cp.y, r: 6, a: Math.min(0.5, cp.speed / 2400) });
            nextRippleAt = t + 0.08;
          }
        }
        ripples = ripples.filter((rp) => {
          rp.r += 140 * dt;
          rp.a -= 0.7 * dt;
          if (rp.a <= 0) return false;
          ctx.strokeStyle = `rgba(222, 160, 0, ${rp.a})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
          ctx.stroke();
          return true;
        });

        // Words float up; a passing ring lights them turmeric (or pulls them in while thinking)
        for (const wd of words) {
          if (!reduceMotion) {
            wd.y -= wd.vy * dt;
            if (wd.y < -40) {
              wd.y = h + 40;
              wd.x = Math.random() * w;
              wd.i = (wd.i + 7) % ORDER_WORDS.length;
            }
          }
          const dx = wd.x - origin.x;
          const dy = wd.y - origin.y;
          const d = Math.hypot(dx, dy);
          let hit = 0;
          for (const ring of rings) {
            const gap = Math.abs(d - ring.r);
            if (gap < 70) hit = Math.max(hit, (1 - gap / 70) * Math.min(1, ring.strength * 1.4));
          }
          // Words step out of the cursor's way and light up as it passes
          let tx = 0;
          let ty = 0;
          if (cp.presence > 0.01) {
            const ex = wd.x - cp.x;
            const ey = wd.y - cp.y;
            const ed = Math.hypot(ex, ey) || 1;
            if (ed < 190) {
              const near = 1 - ed / 190;
              const push = near * near * 90 * cp.presence;
              tx = (ex / ed) * push;
              ty = (ey / ed) * push;
              hit = Math.max(hit, near * 0.9 * cp.presence);
            }
          }
          wd.ox += (tx - wd.ox) * Math.min(1, dt * 7);
          wd.oy += (ty - wd.oy) * Math.min(1, dt * 7);
          wd.glow += (hit - wd.glow) * Math.min(1, dt * 10);

          const word = ORDER_WORDS[wd.i];
          const wobble = reduceMotion ? 0 : Math.sin(t * 0.6 + wd.seed) * 10;
          const lift = wd.glow * 1.12;
          const lit = wd.glow > 0.04;
          const set = lit ? (m === 'thinking' ? sprites.leaf : sprites.turmeric) : sprites.ink;
          const sprite = set[wd.i];
          if (!sprite) continue;
          const k = (wd.size * (1 + wd.glow * 0.18)) / SPRITE_PX;
          const pull = lit && m === 'thinking' ? wd.glow * 0.08 : 0;
          const cx = wd.x + wobble - dx * pull + wd.ox;
          const cy = wd.y - dy * pull + wd.oy;
          ctx.globalAlpha = lit ? Math.min(1, wd.a + lift * (m === 'thinking' ? 0.45 : 0.5)) : wd.a;
          ctx.drawImage(sprite.img, cx - (sprite.w * k) / 2, cy - (sprite.h * k) / 2, sprite.w * k, sprite.h * k);
        }
        ctx.globalAlpha = 1;
      },
      dispose() {
        disposed = true;
        window.removeEventListener('scroll', onScroll);
        cursor.dispose();
      },
    };
  }, !reduceMotion);

  return <canvas ref={ref} aria-hidden="true" className={CANVAS_CLASS} />;
}

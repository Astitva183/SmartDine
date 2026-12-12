import { useEffect } from 'react';

/**
 * Shared SVG lens for the glass bars. Chromium is the only engine that applies an
 * SVG filter inside `backdrop-filter`, so the `sd-refract` class is only set there;
 * everywhere else the bars keep the plain CSS frost. Skipped for reduced motion and
 * reduced transparency, since the warp only reads as glass when things move behind it.
 */
export function GlassFilter() {
  useEffect(() => {
    const brands = (navigator as Navigator & { userAgentData?: { brands?: { brand: string }[] } })
      .userAgentData?.brands;
    const isChromium = Boolean(brands?.some((b) => /Chromium/i.test(b.brand)));
    const calm =
      window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      window.matchMedia('(prefers-reduced-transparency: reduce)').matches;
    if (isChromium && !calm) document.documentElement.classList.add('sd-refract');
    return () => document.documentElement.classList.remove('sd-refract');
  }, []);

  return (
    <svg aria-hidden="true" width="0" height="0" style={{ position: 'absolute' }} focusable="false">
      <filter id="sd-glass-refract" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        {/* Low-frequency noise, softened, read as a slow warp like hand-poured glass */}
        <feTurbulence type="fractalNoise" baseFrequency="0.006 0.018" numOctaves="2" seed="11" result="noise" />
        <feGaussianBlur in="noise" stdDeviation="3" result="softNoise" />
        <feDisplacementMap in="SourceGraphic" in2="softNoise" scale="34" xChannelSelector="R" yChannelSelector="G" />
      </filter>
    </svg>
  );
}

import { flagUrl } from '../data/countries';

interface FlagProps {
  code: string;
  name: string;
  className?: string;
  priority?: boolean;
}

/**
 * Authentic centered flag frame: preserves natural aspect ratio via object-contain
 * inside a clean 4:3 container with hairline border and subtle elevation.
 *
 * Light Mode framing for white/near-white flags (Japan, Poland, Cyprus, Finland,
 * South Korea):
 *   - bg-[var(--surface-subtle)] gives a light grey (#f3f3f7) backing so the flag
 *     body is visible even when it is predominantly white.
 *   - The inset box-shadow provides a 1 px inner frame and a slight elevation
 *     shadow, giving depth in both OLED dark and light themes without adding a
 *     separate element.
 *   - var(--flag-border) is rgba(9,9,11,0.13) in light mode — visible enough to
 *     frame the flag but not heavy enough to draw attention.
 *
 * Dark Mode framing for dark flags (Albania, Papua New Guinea, Jamaica):
 *   - bg-[var(--surface-subtle)] is #101014 — almost black, so dark flags sit
 *     flush and clean with no visible gap.
 *   - var(--flag-border) is rgba(255,255,255,0.12) — a barely-there rim.
 */
export function Flag({ code, name, className = '', priority = false }: FlagProps) {
  return (
    <div
      className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[var(--surface-subtle)] ${className}`}
      style={{
        border: '1px solid var(--flag-border)',
        boxShadow:
          'inset 0 0 0 1px var(--flag-border), 0 1px 3px rgba(0,0,0,0.12)',
      }}
    >
      <img
        src={flagUrl(code)}
        alt={`Flag of ${name}`}
        loading={priority ? 'eager' : 'lazy'}
        decoding={priority ? 'sync' : 'async'}
        draggable={false}
        className="h-full w-full object-contain select-none"
      />
    </div>
  );
}
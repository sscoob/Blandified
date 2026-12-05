import { flagUrl } from '../data/countries';

interface FlagProps {
  code: string;
  name: string;
  className?: string;
  priority?: boolean;
}

/**
 * Authentic centered flag frame: preserves natural aspect ratio via object-contain
 * inside a clean 4:3 container with hairline border so white-bordered or square flags
 * (Switzerland, Vatican City, Nepal, Japan, Poland) render crisply with zero distortion.
 */
export function Flag({ code, name, className = '', priority = false }: FlagProps) {
  return (
    <div
      className={`relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-lg bg-[var(--surface-subtle)] ${className}`}
      style={{ border: '1px solid var(--flag-border)' }}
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

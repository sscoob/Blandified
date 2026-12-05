import { flagUrl } from '../data/countries';

interface FlagProps {
  code: string;
  name: string;
  className?: string;
  priority?: boolean;
}

/**
 * Crisp 4:3 flag with subtle hairline border so white-edged flags
 * (Japan, Poland, Finland, Singapore, Cyprus, etc.) stay legible on both OLED dark and light themes.
 */
export function Flag({ code, name, className = '', priority = false }: FlagProps) {
  return (
    <div
      className={`relative aspect-[4/3] overflow-hidden rounded-lg bg-[var(--surface-subtle)] ${className}`}
      style={{ border: '1px solid var(--flag-border)' }}
    >
      <img
        src={flagUrl(code)}
        alt={`Flag of ${name}`}
        loading={priority ? 'eager' : 'lazy'}
        decoding="async"
        draggable={false}
        className="h-full w-full object-cover select-none"
      />
    </div>
  );
}

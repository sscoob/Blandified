export function FlashcardProgress({ reviewed, total }: { reviewed: number; total: number }) {
  return (
    <div
      role="progressbar"
      aria-label="Cards reviewed"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={reviewed}
      aria-valuetext={`${reviewed} of ${total} cards reviewed`}
      className="h-1 w-full shrink-0 overflow-hidden rounded-full bg-[var(--surface-active)]"
    >
      <div
        className="h-full w-full origin-left rounded-full bg-[var(--accent)] motion-safe:transition-transform motion-safe:duration-300"
        style={{ transform: `scaleX(${total > 0 ? reviewed / total : 0})` }}
      />
    </div>
  );
}

/**
 * Share a finished round as plain text.
 *
 * Uses the native share sheet where available (iOS/Android), falls back to the
 * clipboard on desktop. Contains no personal data: just the mode and the score.
 */

export interface ShareResultInput {
  /** Mode title, e.g. `4 Countries · Level 1`. */
  title: string;
  score: number;
  total: number;
  accuracy: number;
  starred?: boolean;
}

export type ShareOutcome = 'shared' | 'copied' | 'cancelled' | 'failed';

export function formatResultText(input: ShareResultInput): string {
  const lines = [
    `Blandified · ${input.title}`,
    `${input.score}/${input.total} correct · ${input.accuracy}%`,
  ];
  if (input.starred) lines.push('Star earned');
  return lines.join('\n');
}

export async function shareResult(input: ShareResultInput): Promise<ShareOutcome> {
  const text = formatResultText(input);
  const nav = typeof navigator === 'undefined' ? null : navigator;

  if (nav && typeof nav.share === 'function') {
    try {
      await nav.share({ title: 'Blandified', text });
      return 'shared';
    } catch (err) {
      // The user closing the share sheet is a normal cancel, not an error.
      if (err instanceof Error && err.name === 'AbortError') return 'cancelled';
    }
  }

  try {
    if (nav?.clipboard?.writeText) {
      await nav.clipboard.writeText(text);
      return 'copied';
    }
  } catch {
    // Clipboard can be blocked without a permission grant; fall through.
  }

  return 'failed';
}

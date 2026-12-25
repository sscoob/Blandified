import type { DailyProgress } from '../types';

export const DAILY_TOTAL = 10;
const DAY = 86_400_000;

export function localDateKey(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()]
    .map(n => String(n).padStart(2, '0')).join('-');
}

export function isCalendarDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().startsWith(value);
}

// Date-only ISO strings parse at UTC midnight, so consecutive labels stay a day apart across DST.
export function currentStreak(progress: DailyProgress | undefined, date: string): number {
  if (!progress) return 0;
  const gap = Date.parse(date) - Date.parse(progress.lastCompletedDate);
  return gap === 0 || gap === DAY ? progress.streak : 0;
}

const WEEKDAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;

export function weekdayLetter(date: string): string {
  const day = new Date(Date.parse(date)).getUTCDay();
  return WEEKDAYS[day] ?? '';
}

// Use calendar labels, not 24-hour offsets from the user's local clock.
export function dailyCalendar(progress: DailyProgress | undefined, today: string, days = 7) {
  const dates = new Set(progress?.completedDates);
  const end = Date.parse(today);
  return Array.from({ length: days }, (_, i) => {
    const date = new Date(end - (days - 1 - i) * DAY).toISOString().slice(0, 10);
    return { date, weekday: weekdayLetter(date), completed: dates.has(date), isToday: i === days - 1 };
  });
}

export function dailyWeek(progress: DailyProgress | undefined, today: string) {
  return dailyCalendar(progress, today, 7);
}

export function formatCountdownToMidnight(now = new Date()): string {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const totalMins = Math.max(0, Math.floor((midnight.getTime() - now.getTime()) / 60_000));
  if (totalMins < 1) return '< 1m';
  const hours = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
}

// Rebuild counters from sorted unique dates, including when restoring a backup.
export function dailyProgress(completedDates: string[], lastCompletedDate: string, score?: number): DailyProgress {
  let streak = 0;
  let bestStreak = 0;
  let previous = NaN;
  for (const date of completedDates) {
    const day = Date.parse(date);
    streak = day - previous === DAY ? streak + 1 : 1;
    bestStreak = Math.max(bestStreak, streak);
    previous = day;
  }
  return {
    lastCompletedDate, completedDates, streak, bestStreak,
    today: score === undefined ? undefined : {
      date: lastCompletedDate, score, total: DAILY_TOTAL, accuracy: Math.round(score * 100 / DAILY_TOTAL),
    },
  };
}

export function completeDaily(prev: DailyProgress | undefined, date: string, score: number): DailyProgress {
  if (prev && date <= prev.lastCompletedDate) return prev;
  return dailyProgress([...(prev?.completedDates ?? []), date], date, score);
}

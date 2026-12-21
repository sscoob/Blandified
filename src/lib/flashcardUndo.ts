export interface RatingSnapshot<Card, Progress> {
  index: number;
  review: Card[];
  id: string;
  previous: Progress | undefined;
}

// A first rating creates a record. Undo must make that card unseen again.
export function restoreRating<T>(records: Record<string, T>, id: string, previous: T | undefined) {
  const restored = { ...records };
  if (previous === undefined) delete restored[id];
  else restored[id] = previous;
  return restored;
}

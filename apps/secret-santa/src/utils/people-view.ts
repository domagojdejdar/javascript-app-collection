/** From this many people, themes with tiles show rows instead */
const COMPACT_FROM = 12;

export const isCompact = (count: number): boolean => count >= COMPACT_FROM;

/** The first letter of a name, for the mark next to it */
export const initialOf = (name: string): string =>
  ([...name.trim()][0] ?? '').toUpperCase();

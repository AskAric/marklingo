// Spaces, for the writers. The comparison has its own idea of them, so that a mistake here does not go unnoticed.
// Patterns such as /\s+$/ try every space of a long run anew, which takes very long. These look at each one once.

/** Several of these are one, and at the edge of a line they are nothing. Others, such as &nbsp; and the wide one of Chinese text, all show. */
export const SPACES = " \t\r\n\f";
/** The same, and the space without a width. */
export const INVISIBLE = `${SPACES}\u200b`;

/** Leaves out these characters at both ends of a text, or only at one. */
export function trim(text: string, characters: string, { start = true, end = true } = {}): string {
  let [from, to] = [0, text.length];
  while (start && from < to && characters.includes(text[from])) from++;
  while (end && from < to && characters.includes(text[to - 1])) to--;
  return text.slice(from, to);
}

/** Whether there is nothing to see. */
export const isBlank = (text: string) => trim(text, INVISIBLE) === "";

/** The spaces of any kind before a text, the text, and the spaces after it. */
export function splitSpace(text: string): [string, string, string] {
  const from = text.length - text.trimStart().length;
  const core = text.trim();
  return [text.slice(0, from), core, text.slice(from + core.length)];
}

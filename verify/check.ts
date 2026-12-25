import type { Domain } from "./domains.ts";

/** Counts something that is not wrong, but worth a look, with the input it was found in. */
export type Note = (what: string, example: string) => void;

/** Remembers its last answer. Checks with the same `domain` get each input one after the other, and often ask the same of it. */
export function remembered<Answer>(answer: (input: string) => Answer): (input: string) => Answer {
  let last: { input: string; found: Answer } | undefined;
  return input => (last?.input === input ? last : (last = { input, found: answer(input) })).found;
}

/** Something that has to hold for every input of a domain. `wrong` says what is wrong with one, if anything is. */
export type Check = { name: string; full?: boolean; domain: () => Domain<string>; wrong: (input: string, note: Note) => string | undefined };

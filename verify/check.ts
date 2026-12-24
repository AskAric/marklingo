import type { Domain } from "./domains.ts";

/** Counts something that is not wrong, but worth a look, with the input it was found in. */
export type Note = (what: string, example: string) => void;

/** Something that has to hold for every input of a domain. `wrong` says what is wrong with one, if anything is. */
export type Check = { name: string; full?: boolean; domain: () => Domain<string>; wrong: (input: string, note: Note) => string | undefined };

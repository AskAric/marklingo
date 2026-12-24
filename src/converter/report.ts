// What a conversion says about itself. An empty report is a promise, so no code can simply write
// one down: it takes a `Proof`, and only the comparison in this file makes one.
import type { Source } from "../gfm/source.ts";
import type { Warning } from "../gfm/warnings.ts";
import { isExact } from "../validator/checker.ts";
import type { Checker, Reading } from "../validator/checker.ts";
import { keepsAll } from "../validator/kept.ts";
import { ofMarkdown } from "../validator/meaning.ts";

/** A part of the Markdown that Jira shows in another way. `source` is the Markdown of it. */
export type Difference = Warning & {
  /** Where it starts in the Markdown, counted from 1. */
  line: number;
};
/** One of them in the list of its kind. */
export type Found = Omit<Difference, "kind">;
/** At least one. */
export type Some = [Found, ...Found[]];

/**
 * That Jira shows a whole document, as somebody wrote it, exactly or in the closest form there is.
 * The private field makes the compiler refuse anything else in its place, also the other level.
 */
export class Proof<Output, Level extends "exact" | "close"> {
  readonly level: Level;
  readonly #reading: Reading<Output>;

  private constructor(level: Level, reading: Reading<Output>) {
    this.level = level;
    this.#reading = reading;
  }

  /** Writes the document, reads it back, and compares it with what the Markdown means, and with its text. Nothing if it is wrong. */
  static of<Output>(source: Source, checker: Checker<Output>): Proof<Output, "exact"> | Proof<Output, "close"> | undefined {
    const reading = checker.rightly(source.root);
    if (!reading || !keepsAll(source, reading.shown)) return undefined;
    // `root` may have lists that were joined. To be exact is to mean what was written.
    const meant = ofMarkdown(source.original, checker.newline);
    return isExact({ meant, shown: reading.shown }) ? new Proof("exact", reading) : new Proof("close", reading);
  }

  /** The only way to what was written. It throws for anything that a cast has made look like a proof. */
  static reading<Output>(proof: Proof<Output, "exact" | "close">): Reading<Output> {
    return proof.#reading;
  }
}

export type Report<Output> =
  | { proof: Proof<Output, "exact">; unsupported: []; approximated: [] }
  | { proof: Proof<Output, "close">; unsupported: []; approximated: Some }
  | { output: Output; unsupported: Some; approximated: Found[] };

/** A report in plain words: one list, in the order of the text. */
export function plain<Output>(report: Report<Output>): { output: Output; warnings: Difference[] } {
  const output = "proof" in report ? Proof.reading(report.proof).output : report.output;
  const unsupported = report.unsupported.map((one): Difference => ({ kind: "unsupported", ...one }));
  const approximated = report.approximated.map((one): Difference => ({ kind: "approximated", ...one }));
  return { output, warnings: [...unsupported, ...approximated].sort((a, b) => a.line - b.line) };
}

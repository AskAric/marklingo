// Writes a document, reads the result back, and compares. Nothing is known here about what Jira
// cannot show: whatever does not come back as it was meant is a difference.
import type { Root } from "mdast";
import type { Newline } from "../gfm/source.ts";
import { ofMarkdown, same } from "./meaning.ts";
import type { Meaning, Tolerance, Tolerated } from "./meaning.ts";

/** One of the two formats that Jira takes. */
export type Target<Output> = {
  /** Whether a numbered list can only go on counting after another block if the two lists are one. */
  joinsLists: boolean;
  /** The differences that the closest form there is may have. */
  tolerated: Tolerated;
  write(root: Root, newline: Newline): Output;
  /** What the output shows. Throws if it is not valid. */
  read(output: Output): Meaning[];
};

/** What was written, what it was to mean, and what it shows. */
export type Reading<Output> = { output: Output; meant: Meaning[]; shown: Meaning[] };

const NOTHING: Tolerated = new Set();

/** Whether Jira shows just what was meant, with no difference at all. */
export const isExact = ({ meant, shown }: Pick<Reading<unknown>, "meant" | "shown">) => same(meant, shown, NOTHING);

export class Checker<Output> {
  readonly target: Target<Output>;
  readonly newline: Newline;

  constructor(target: Target<Output>, newline: Newline) {
    this.target = target;
    this.newline = newline;
  }

  /** What Jira shows for a document. Nothing if there is no spelling for it, or it shows something Markdown has no word for. */
  read(root: Root): Reading<Output> | undefined {
    try {
      const output = this.target.write(root, this.newline);
      return { output, meant: ofMarkdown(root, this.newline), shown: this.target.read(output) };
    } catch (error) {
      if (error instanceof RangeError) throw error;
      return undefined;
    }
  }

  /** The same, but nothing if what Jira shows is not even close. */
  rightly(root: Root): Reading<Output> | undefined {
    const reading = this.read(root);
    return reading && same(reading.meant, reading.shown, this.target.tolerated) ? reading : undefined;
  }

  readonly holds = (root: Root): boolean => this.rightly(root) !== undefined;

  /** The differences that a document has, by name. */
  readonly differences = (root: Root): Tolerance[] => {
    const reading = this.rightly(root);
    // Nothing else is looked at if there is no difference, which is common, or if it is not right at all.
    if (!reading || isExact(reading)) return [];
    // One after the other is taken away, as two of them can explain the same thing.
    const needed = new Set(this.target.tolerated);
    for (const one of this.target.tolerated) if (needed.delete(one) && !same(reading.meant, reading.shown, needed)) needed.add(one);
    return [...needed];
  };
}

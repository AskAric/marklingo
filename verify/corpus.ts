// The examples of the GFM specification and the other tests of cmark-gfm. They come with its source, which `npm run cmark` gets.
import { readFileSync } from "node:fs";
import type { Domain } from "./domains.ts";

const FILES = ["spec", "extensions", "regression"];
/** The Markdown of an example, above a line with only a `.` and what cmark-gfm makes of it. */
const EXAMPLE = /^`{32} example.*\n([^]*?)^\.$/gm;

export function specification(): Domain<string> {
  const all = FILES.flatMap(file => [...readFileSync(new URL(`../.cache/cmark-gfm/test/${file}.txt`, import.meta.url), "utf8").matchAll(EXAMPLE)]);
  return { size: all.length, at: index => all[index][1].replaceAll("→", "\t") };
}

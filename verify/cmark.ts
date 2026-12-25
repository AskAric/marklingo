// cmark-gfm, the parser of GitHub. What it reads is what GFM means here. See AGENTS.md.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/** Text is a string. Any other node has what cmark-gfm says of it, and the nodes in it. */
export type CmarkNode = string | [type: string, says: string[], inside: CmarkNode[]];

type Parser = { parse: (markdown: string) => string };
const FILE = fileURLToPath(new URL("../.cache/cmark.node", import.meta.url));
let loaded: Parser | undefined;

/** Loaded when it is first needed: the tests import files that import this one, and have to run without it. */
function load(): Parser {
  if (!existsSync(FILE)) throw new Error("cmark-gfm is not there yet. Make it with: npm run cmark");
  return createRequire(import.meta.url)(FILE) as Parser;
}

/** The blocks that cmark-gfm reads, with tables, strikethrough, autolinks, task lists and footnotes turned on. */
export function cmark(markdown: string): CmarkNode[] {
  const [, , blocks] = JSON.parse((loaded ??= load()).parse(markdown)) as Exclude<CmarkNode, string>;
  return blocks;
}

// Reads tasks as cmark-gfm does, in extensions/tasklist.c. It looks at the whole line:
//   - Only one marker of a list may stand before `[x]`, so there is no task in a quote, or in `- - [x] a`.
//   - `[x]` anywhere in that line means that the task is done, as in `- [ ] a [x]`.
import type { Extension as FromMarkdown } from "mdast-util-from-markdown";
import type { Construct, Extension } from "micromark-util-types";
import type { Tables } from "./tables.ts";
import { isLineEnd, take, takeSpaces } from "./take.ts";

const LINE = /^[ \t]*(?:[-+*]|\d+.)[ \t]+\[[ xX]\][ \t\v\f]/;
/** What makes a task a done one, wherever it is in the line. */
export const DONE = /\[[xX]\]/;

/** For the parser, and for what makes a tree of it. `source` is the whole Markdown. */
export function tasks(source: string, { table, paragraph }: Tables): { syntax: Extension; tree: FromMarkdown } {
  const lineAt = (offset: number) => {
    const start = source.lastIndexOf("\n", offset - 1) + 1;
    const end = source.indexOf("\n", offset);
    return { before: offset - start, line: source.slice(start, end < 0 ? undefined : end) };
  };
  const task: Construct = {
    tokenize(effects, ok, nok) {
      const { before, line } = lineAt(this.now().offset);
      // Up to the space after the marker.
      if (LINE.exec(line)?.[0].length !== before + 4) return nok;
      // What is left is a table or the text of a paragraph, also `# a`.
      const text = effects.attempt(table, ok, effects.attempt(paragraph, ok));
      return take(effects, ["taskMarker", 3], takeSpaces(effects, () => code => (isLineEnd(code) ? ok : text)(code)));
    },
  };
  return {
    syntax: { flow: { ["[".charCodeAt(0)]: task } },
    tree: {
      enter: {
        taskMarker(token) {
          const item = this.stack.findLast(node => node.type === "listItem")!;
          item.checked = DONE.test(lineAt(token.start.offset).line);
        },
      },
    },
  };
}

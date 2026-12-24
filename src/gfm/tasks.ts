// Reads tasks as cmark-gfm does, in extensions/tasklist.c. It looks at the whole line:
//   - Only one marker of a list may stand before `[x]`, so there is no task in a quote, or in `- - [x] a`.
//   - `[x]` anywhere in that line means that the task is done, as in `- [ ] a [x]`.
import type { Extension as FromMarkdown } from "mdast-util-from-markdown";
import { content } from "micromark-core-commonmark";
import { gfm } from "micromark-extension-gfm";
import type { Code, Construct, Extension } from "micromark-util-types";

declare module "micromark-util-types" {
  interface TokenTypeMap {
    taskMarker: "taskMarker";
  }
}

const LINE = /^[ \t]*(?:[-+*]|\d+.)[ \t]+\[[ xX]\][ \t\v\f]/;
/** What makes a task a done one, wherever it is in the line. */
export const DONE = /\[[xX]\]/;

const TABLE = gfm().flow!.null!;

/** For the parser, and for what makes a tree of it. `source` is the whole Markdown. */
export function tasks(source: string): { syntax: Extension; tree: FromMarkdown } {
  const lineAt = (offset: number) => {
    const start = source.lastIndexOf("\n", offset - 1) + 1;
    const end = source.indexOf("\n", offset);
    return { before: offset - start, line: source.slice(start, end < 0 ? undefined : end) };
  };
  const task: Construct = {
    tokenize(effects, ok, nok) {
      const { before, line } = lineAt(this.now().offset);
      // Up to the space after the marker.
      const isTask = LINE.exec(line)?.[0].length === before + 4;
      return code => {
        if (!isTask) return nok(code);
        effects.enter("taskMarker");
        effects.consume(code);
        return sign;
      };
      function sign(code: Code) {
        effects.consume(code);
        return end;
      }
      function end(code: Code) {
        effects.consume(code);
        effects.exit("taskMarker");
        effects.enter("linePrefix");
        return space;
      }
      function space(code: Code) {
        // A space, a tab, and what a tab stands for.
        if (code === 32 || code === -2 || code === -1) {
          effects.consume(code);
          return space;
        }
        effects.exit("linePrefix");
        // What is left is a table or the text of a paragraph, also `# a`.
        return code === null || code < -2 ? ok(code) : effects.attempt(TABLE, ok, effects.attempt(content, ok, nok))(code);
      }
    },
  };
  return {
    syntax: { flow: { ["[".charCodeAt(0)]: task }, disable: { null: ["tasklistCheck"] } },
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

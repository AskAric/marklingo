// Tables as cmark-gfm reads them, in extensions/table.c, and what a table does to the paragraph above it:
//   - The last line of a paragraph is the first row of a table if `| - |` is below it, also after 4 spaces, and also a tag such as `<br>`.
//   - What is left of the paragraph has no definitions: `[a]: b\n| c |\n| - |` shows its first line.
//   - A `\|` is a `|` before anything else is read. So `\\|` is a `|` too, and never the end of a cell.
//   - A row that is only a `|` ends the table.
//   - Where `| - |` was below a line that cannot be its first row, the paragraph has no table any more.
import type { Construct, State, TokenType } from "micromark-util-types";
import { content, definition } from "micromark-core-commonmark";
import { gfm } from "micromark-extension-gfm";
import { take, takeSpaces, type Part } from "./take.ts";

export type Tables = {
  table: Construct;
  /** A table right below a paragraph, whose first row would be code after its spaces. */
  indented: Construct;
  /** A paragraph, and the definitions at its start. */
  paragraph: Construct;
  definition: Construct;
  escape: Construct;
  /** Whether this line is the first row of a table that ends a paragraph. */
  startsAt(line: number): boolean;
  /** What cmark-gfm has of a piece of the source that starts in this line, before it reads what is in a paragraph or cell. */
  textIn(piece: string, line: number): string;
};

/** By their first sign. micromark makes one text of all that is in a cell, whatever the parts of it are called. */
const TYPES: Record<string, TokenType> = { "|": "tableCellDivider", ":": "tableDelimiterMarker", "-": "tableDelimiterFiller", " ": "whitespace", "\t": "whitespace" };
const partsOf = (row: string): Part[] => [...row.matchAll(/[|: \t]|(?:(?<=\\)\||[^|:])+/g)].map(([part]) => [TYPES[part[0]] ?? "data", part.length]);

/** What is between the `|` of a row. There is no cell before the first one, or after the last one. */
function cellsOf(row: string): string[] {
  const cells = row.split(/(?<!\\)\|/);
  if (/^[ \t]*$/.test(cells.at(-1)!)) cells.pop();
  return cells[0] === "" ? cells.slice(1) : cells;
}

/** What cells a row like `| - | :-: |` has, or none if it is not like that. Without any `|` or `:` it is the line below a heading. */
function dashesOf(row: string): string[] {
  const cells = cellsOf(row);
  return /[|:]/.test(row) && cells.every(cell => /^[ \t]*:?-+:?[ \t]*$/.test(cell)) ? cells : [];
}

/** For one document. `source` is the whole Markdown. */
export function tables(source: string): Tables {
  const [{ resolveAll }] = gfm().flow!.null as Construct[];
  /** The first row of the last table. */
  let first = { line: 0, offset: 0 };
  /** Where the last paragraph starts. */
  let start = 0;
  /** The last line that `| - |` was below, but with another number of cells. */
  let refused = 0;
  /** The lines of tables, and of the paragraphs above them. */
  const lines = new Set<number>();
  /** The lines that go on with a paragraph without the `>` or the spaces of the quote or item it is in. */
  let lazy: Record<number, boolean> = {};
  const textAt = (offset: number) => {
    const rest = /[^\n]*/y;
    rest.lastIndex = offset;
    return rest.exec(source)![0];
  };

  const table: Construct = {
    resolveAll,
    tokenize(effects, ok, nok) {
      const { interrupt, parser } = this;
      const { line, offset } = this.now();
      const row = textAt(offset);
      const count = cellsOf(row).length;
      const done: State = code => {
        lines.add(line);
        return ok(code);
      };
      const above = this.events.findLast(([, { type }]) => type !== "lineEnding" && type !== "linePrefix")?.[1].type;
      if (above === "tableHead" || above === "tableRow") return count === 0 || parser.lazy[line] ? nok : take(effects, ["tableRow", partsOf(row)], done);
      if (interrupt && refused >= start) return nok;
      const second: State = code => {
        if (code === null || parser.lazy[line + 1]) return nok(code);
        const dashes = textAt(this.now().offset);
        const { length } = dashesOf(dashes);
        if (length > 0 && length !== count) refused = line;
        if (length === 0 || length !== count) return nok(code);
        return take(effects, ["tableDelimiterRow", partsOf(dashes)], code => {
          effects.exit("tableHead");
          first = { line, offset };
          return done(code);
        })(code);
      };
      return code => {
        effects.enter("tableHead");
        return take(effects, ["tableRow", partsOf(row)], code => {
          if (code === null) return nok(code);
          effects.enter("lineEnding");
          effects.consume(code);
          effects.exit("lineEnding");
          return takeSpaces(effects, width => (width < 4 ? second : nok));
        })(code);
      };
    },
  };

  const paragraph: Construct = {
    ...content,
    tokenize(effects, ok, nok) {
      // It is no reason to end another one.
      if (this.interrupt) return nok;
      start = this.now().line;
      ({ lazy } = this.parser);
      const check: typeof effects.check = (next, goOn, end) => effects.check(orTable(next as Construct), goOn, end);
      return content.tokenize.call(this, { ...effects, check }, code => {
        // Up to a table right below it, if there is one.
        for (let above = start; above < first.line; above++) lines.add(above);
        return ok(code);
      }, nok);
    },
  };

  /** `next` says whether the next line belongs to a paragraph. After 4 spaces that is so for micromark, but it can still be a table. */
  const orTable = (next: Construct): Construct => ({
    tokenize(effects, ok, nok) {
      return next.tokenize.call(this, effects, effects.interrupt(table, nok, ok), nok);
    },
  });

  const indented: Construct = {
    tokenize(effects, ok, nok) {
      return this.now().line === first.line ? takeSpaces(effects, () => effects.attempt(table, ok)) : nok;
    },
  };

  return {
    table, indented, paragraph,
    startsAt: line => line === first.line,
    textIn(piece, line) {
      const text = piece.split("\n").map((text, i) => (i === 0 || lazy[line + i] ? text : text.replace(/^[ \t]+/, ""))).join("\n");
      return lines.has(line) ? text.replaceAll("\\|", "|") : text;
    },
    definition: {
      tokenize(effects, ok, nok) {
        const { line, offset } = this.now();
        // A table further down was not looked at yet. A line of a quote without its `>` keeps its spaces, and no definition starts with one.
        const isText = offset < first.offset || (this.parser.lazy[line] && this.events.at(-1)?.[1].type === "linePrefix");
        return isText ? nok : definition.tokenize.call(this, effects, ok, nok);
      },
    },
    escape: {
      tokenize(effects, ok, nok) {
        const { line, offset } = this.now();
        return lines.has(line) && source.startsWith("\\\\|", offset) ? take(effects, ["characterEscape", [["escapeMarker", 2], ["characterEscapeValue", 1]]], ok) : nok;
      },
    },
  };
}

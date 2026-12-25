// The Markdown that somebody wrote: its text, and the tree that says what it means.
import type { List, Nodes, Root } from "mdast";
import { withoutComments } from "./html.ts";
import { parseMarkdown, plainLines } from "./parse.ts";
import { resolve } from "./resolve.ts";
import { everything } from "./tree.ts";

/** What a single newline inside a paragraph becomes. */
export type Newline = "break" | "space";

/** The text alone, and where the nodes of its tree stand in it. */
export class Text {
  readonly markdown: string;
  readonly #lineStarts: number[];
  /** The quotes in it, and the HTML with comments. The outer ones come first. */
  protected quotes: Nodes[] = [];
  protected commented: Nodes[] = [];

  constructor(markdown: string) {
    // The places the parser gives are only right for a text that it does not change any more.
    // Half an emoji, as at the end of a text that was cut off, is U+FFFD on GitHub, and may not be sent.
    this.markdown = plainLines(markdown.replace(/^\ufeff+/, "").toWellFormed());
    this.#lineStarts = [0, ...Array.from(this.markdown.matchAll(/\n/g), ({ index }) => index + 1)];
  }

  /** The line a node starts in, counted from 1. The parser moves the start of some, but not the line it says they are in. */
  lineOf(node: Nodes): number {
    const start = node.position?.start.offset ?? 0;
    let [from, to] = [0, this.#lineStarts.length];
    while (to - from > 1) {
      const middle = (from + to) >> 1;
      if (this.#lineStarts[middle] <= start) from = middle;
      else to = middle;
    }
    return from + 1;
  }

  /** The Markdown of a node. */
  of(node: Nodes): string {
    return this.#cut(node, []);
  }

  /** The Markdown of a node without the comments in it, which nobody was to see. */
  visible(node: Nodes): string {
    return this.#cut(node, this.commented);
  }

  #cut(node: Nodes, commented: Nodes[]): string {
    if (!node.position) return this.markdown;
    const { start, end } = node.position;
    let source = "";
    let at = start.offset;
    for (const { position } of commented) {
      const [from, to] = [position!.start.offset!, position!.end.offset!];
      if (from < start.offset! || to > end.offset!) continue;
      source += this.markdown.slice(at, from) + withoutComments(this.markdown.slice(from, to));
      at = to;
    }
    source += this.markdown.slice(at, end.offset);
    if (!source.includes("\n")) return source;
    // Lines after the first still have the markers of the quotes and items around them.
    const around = this.quotes.filter(({ position }) => position!.start.offset! < start.offset! && start.offset! < position!.end.offset!);
    const [quotes, column] = [around.map(quote => this.#columnOf(quote)), this.#columnOf(node)];
    const lines = source.split("\n").map((line, i) => (i ? withoutMarkers(line, quotes, column) : line));
    return lines.slice(0, Math.max(lines.findLastIndex(line => line.trim()), 0) + 1).join("\n");
  }

  /** How far from the start of its line a node starts. */
  #columnOf(node: Nodes): number {
    let column = 0;
    for (const sign of this.markdown.slice(this.#lineStarts[this.lineOf(node) - 1], node.position!.start.offset)) column += widthOf(sign, column);
    return column;
  }
}

/** A whole document. It is only made from the text itself, so its tree is never one that was repaired. */
export class Source extends Text {
  /** The tree as the parser made it. */
  readonly parsed: Root;
  /** What the Markdown means. */
  readonly original: Root;
  /** What to write. A list that goes on counting after another block is one with the list before it, if `joinsLists`. */
  readonly root: Root;

  constructor(markdown: string, { joinsLists }: { joinsLists: boolean }) {
    super(markdown);
    this.parsed = parseMarkdown(this.markdown);
    const all = everything(this.parsed);
    this.quotes = all.filter(({ type }) => type === "blockquote");
    this.commented = all.filter(node => node.type === "html" && node.value.includes("<!--"));
    this.original = resolve(this.parsed);
    this.root = joinsLists ? resolve(this.parsed, { join: true }) : this.original;
  }

  /** The lists in `root` that are more than one list in the Markdown. */
  joined(root: Root): List[] {
    if (this.root === this.original) return [];
    const ends = new Map(listsIn(this.original).map(({ position }) => [position?.start.offset, position?.end.offset]));
    return listsIn(root).filter(({ position }) => position && ends.get(position.start.offset) !== position.end.offset);
  }
}

const listsIn = (root: Root): List[] => everything(root).filter(node => node.type === "list");

/** A tab goes on to the next column that can be divided by 4. */
const widthOf = (sign: string, column: number) => (sign === "\t" ? 4 - (column % 4) : 1);

/** A line without the markers of `quotes`, which start in these columns, and without the spaces before the column `end`. Any other `>` is text. */
function withoutMarkers(line: string, quotes: number[], end: number): string {
  let [rest, column] = [line, 0];
  /** How much further to the right than in the first line everything is. */
  let shift = 0;
  const widthOfSpaces = (spaces: string) => [...spaces].reduce((width, sign) => width + widthOf(sign, column + width), 0);
  for (const quote of quotes) {
    const [, spaces, after] = /^([ \t]*)([^]*)$/.exec(rest)!;
    const at = column + widthOfSpaces(spaces);
    // After more than three spaces, a `>` is no marker.
    if (after[0] !== ">" || at > quote + shift + 3) break;
    [rest, column, shift] = [after.slice(1), at + 1, at - quote];
  }
  for (; column < end + shift && /^[ \t]/.test(rest); rest = rest.slice(1)) column += widthOf(rest[0], column);
  // What a tab has more belongs to the text.
  return " ".repeat(Math.max(column - end - shift, 0)) + rest;
}

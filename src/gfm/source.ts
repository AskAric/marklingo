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

  constructor(markdown: string) {
    // The places the parser gives are only right for a text that it does not change any more.
    this.markdown = plainLines(markdown.replace(/^\ufeff+/, ""));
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
    return this.#cut(node, everything(node).filter(one => one.type === "html" && one.value.includes("<!--")));
  }

  #cut(node: Nodes, commented: Nodes[]): string {
    if (!node.position) return "value" in node ? node.value : this.markdown;
    const { start, end } = node.position;
    let source = "";
    let at = start.offset;
    for (const { position } of commented) {
      source += this.markdown.slice(at, position?.start.offset) + withoutComments(this.markdown.slice(position?.start.offset, position?.end.offset));
      at = position?.end.offset;
    }
    source += this.markdown.slice(at, end.offset);
    // Lines after the first still have the markers of the quotes and items around them.
    const indent = new RegExp(`^[ \\t>]{0,${start.column - 1}}`);
    return source.split("\n").map((line, i) => (i ? line.replace(indent, "") : line)).join("\n").replace(/\n\s*$/, "");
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

// Whether the text somebody wrote is all there in what Jira shows. The comparison starts from the tree
// that the parser made, so what the parser skips would be missing on both sides, and nobody would see it.
// This looks at the Markdown itself: every letter and number of it, and every sign that is not ASCII, has to
// show, in the same order. The only ones that may be missing are in what GFM shows nobody, such as the address
// of a link. A node of the tree has to say so, and a part that was skipped has none.
import type { Nodes } from "mdast";
import { commentsIn } from "../gfm/html.ts";
import type { Source } from "../gfm/source.ts";
import { everything } from "../gfm/tree.ts";
import type { Line, Meaning } from "./blocks.ts";

/** Signs in ASCII may be Markdown, so they do not count. Neither do spaces, and what has no look. */
const COUNTS = /[^\p{C}\p{Z}\0-\/:-@[-`{-\x7f]/gu;
/** A sign spelled by its name or number. It shows as another one. */
const ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]*);/gi;

type Range = [from: number, to: number];

export function keepsAll({ markdown, parsed }: Pick<Source, "markdown" | "parsed">, shown: Meaning[]): boolean {
  const hidden = new Uint8Array(markdown.length);
  for (const [from, to] of [...rangesOf(markdown, ENTITY), ...everything(parsed).flatMap(node => hiddenIn(node, markdown))]) hidden.fill(1, from, to);
  const text = shown.map(textOf).join("");
  let at = 0;
  for (const { 0: sign, index } of markdown.matchAll(COUNTS)) {
    if (hidden[index]) continue;
    at = text.indexOf(sign, at) + sign.length;
    if (at < sign.length) return false;
  }
  return true;
}

/** What GFM does not show of a node, apart from what is in its children. */
function hiddenIn(node: Nodes, markdown: string): Range[] {
  if (!node.position) return [];
  const [start, end] = [node.position.start.offset!, node.position.end.offset!];
  const source = markdown.slice(start, end);
  const first = (pattern: RegExp): Range[] => rangesOf(source, pattern).slice(0, 1).map(([from, to]) => [start + from, start + to]);
  switch (node.type) {
    case "definition":
      return [[start, end]];
    case "link":
    case "linkReference": {
      const from = node.children.at(-1)?.position?.end.offset ?? start;
      // The label may end on another line, after the marker of a quote.
      return /^\[?[\s>]*\]/.test(markdown.slice(from, end)) ? [[from, end]] : [];
    }
    case "image":
    case "imageReference":
      return first(/\][([][^]*/g);
    case "code":
      return first(/^(?:```|~~~).*/g);
    case "listItem":
      return first(node.checked == null ? /^\d+/g : /^(?:[-+*]|\d+.)\s+\[[ xX]\]/g);
    case "table": {
      const width = node.children[0].children.length;
      return node.children.flatMap(row => row.children.slice(width)).flatMap(({ position }): Range[] => (position ? [[position.start.offset!, position.end.offset!]] : []));
    }
    case "html":
      return [...commentsIn(source), ...rangesOf(source, /<[^<>]*>/g)].map(([from, to]) => [start + from, start + to]);
    default:
      return [];
  }
}

const rangesOf = (text: string, pattern: RegExp): Range[] => Array.from(text.matchAll(pattern), ({ 0: found, index }) => [index, index + found.length]);

/** The text of a block, with the descriptions of the images in it. */
export function textOf(block: Meaning): string {
  if (block[0] === "code") return String(block[1]);
  return block.map(part => {
    if (typeof part !== "object") return "";
    if (Array.isArray(part)) return textOf(part);
    if ("unless" in part) return part.unless === "description" ? part.value : "";
    // An image is a block of its own.
    return (part satisfies Line).paragraphs.flat().map(({ text }) => text).join("");
  }).join("");
}

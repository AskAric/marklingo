import type { AdfNode } from "../adf/adf.ts";
import { SPACES, trim } from "../util/spaces.ts";
import { writeCodeBlock } from "./code.ts";
import { encodeAddress, writeLine } from "./line.ts";
import { toLines } from "./span.ts";

const TAKES_BREAK = new Set(["bulletList", "orderedList", "table", "rule"]);
/** Text that shows as nothing. Jira drops an item without text, and the empty lines at the start of a paragraph. */
const BLANK = "\u200b";
/** Jira reads lists up to this depth. Every level repeats the markers of all levels above it, so more would also get very long. */
const MAX_LIST_DEPTH = 20;
/** A line break written out, for where an empty line would end the block. */
const BREAK = "\\\\";
const SPACED_BREAK = ` ${BREAK} `;

/** Spells ADF as wiki markup. It does not know what Jira cannot show: whoever calls it has to read the result back. */
export function toWiki(nodes: AdfNode[]): string {
  const blocks = nodes.map(node => [node, block(node)] as const).filter(([, text]) => text);
  // After some blocks Jira misses a line break, and would split the lines of the next paragraph.
  return blocks.map(([node, text], i) => text + (i === blocks.length - 1 ? "" : TAKES_BREAK.has(node.type) ? "\n\n\n" : "\n\n")).join("");
}

function block(node: AdfNode): string {
  const content = node.content ?? [];
  switch (node.type) {
    case "paragraph":
      return inline(content);
    case "heading": {
      const text = inline(content, SPACED_BREAK);
      return text && `h${node.attrs?.level}. ${text}`;
    }
    case "codeBlock":
      return writeCodeBlock(content.map(child => child.text ?? "").join(""), String(node.attrs?.language ?? ""));
    case "rule":
      return "----";
    case "bulletList":
    case "orderedList":
      return list(node);
    case "blockquote": {
      const text = toWiki(content);
      return text && `{quote}\n${text}\n{quote}`;
    }
    case "table":
      return content.map(row).join("\n");
    case "mediaSingle":
      return image(content[0]);
  }
  throw new Error(`No wiki markup for ${node.type}`);
}

const inline = (content: AdfNode[], separator = "\n", cell = {}) => join(linesOf(content, cell), separator);

/** The lines of a paragraph, without the empty ones at the end, which nobody sees. */
function linesOf(content: AdfNode[], { inCell = false, guarded = false } = {}): string[] {
  const lines = toLines(content, inCell).map(line => trim(writeLine(line, { inCell, guarded }), SPACES));
  const shown = lines.slice(0, lines.findLastIndex(Boolean) + 1);
  if (shown[0] === "") shown[0] = BLANK;
  return shown;
}

function join(lines: string[], separator: string): string {
  // Right before a line break, a backslash undoes it.
  return lines.map(line => (line === "" && separator === "\n" ? BREAK : line.endsWith("\\") ? `${line} ` : line)).join(separator);
}

function image({ attrs = {} }: AdfNode): string {
  // Jira would cut the text off at some of these, or read them as markup.
  const alt = String(attrs.alt ?? "").replace(/[|!,\\{}\s]+/g, " ").trim();
  return `!${encodeAddress(String(attrs.url)).replaceAll("!", "%21")}${alt && `|alt=${alt}`}!`;
}

function row({ content = [] }: AdfNode): string {
  let out = "";
  let ahead = { bracket: false, bang: false };
  // From the end, because what comes after a cell decides how to spell it.
  for (const { type, content: blocks = [] } of content.toReversed()) {
    let text = cell(blocks, false);
    if (runsOn(text, ahead)) text = cell(blocks, true);
    ahead = endsIn(text, ahead);
    out = (type === "tableHeader" ? "||" : "|") + (text || " ") + out;
  }
  return out + (content.at(-1)?.type === "tableHeader" ? "||" : content.length > 0 ? "|" : "");
}

function cell(blocks: AdfNode[], guarded: boolean): string {
  // After an image, Jira would read a new line as a new paragraph.
  return blocks.map((child, i) => (child.type === "paragraph" ? inline(child.content ?? [], i > 0 ? SPACED_BREAK : "\n", { inCell: true, guarded }) : block(child))).filter(Boolean).join("\n");
}

/** Whether Jira would find the end of a link or image, looking from the start of a cell through the rest of the row. */
type Ahead = { bracket: boolean; bang: boolean };
function endsIn(text: string, after: Ahead): Ahead {
  const bracket = /[[\]\n]/.exec(text)?.[0];
  const bang = /^(?:\\.|[^\\!\n]|!(?=[a-z\d\u0080-\uffff]))*([!\n])/i.exec(text);
  return { bracket: bracket ? bracket === "]" : after.bracket, bang: bang ? bang[1] === "!" && !bang[0].endsWith(" !") : after.bang };
}

/** Whether a cell has the start of a link or image that ends in a later cell. Jira looks for one also where it is escaped. */
function runsOn(text: string, ahead: Ahead): boolean {
  if (ahead.bracket && /\[[^[\]\n]*$/.test(text)) return true;
  const last = [...text.matchAll(/(?<![a-z\d\u0080-\uffff])!(?! )/gi)].at(-1);
  return ahead.bang && last !== undefined && !/[\n]/.test(text.slice(last.index));
}

/** `parent` is the marker of the item around the list, such as "#*". */
function list(node: AdfNode, parent = ""): string {
  if (Number(node.attrs?.order ?? 1) !== 1) throw new Error("Wiki markup counts from 1");
  if (parent.length === MAX_LIST_DEPTH) throw new Error(`Wiki markup has lists up to ${MAX_LIST_DEPTH} levels`);
  const marker = parent + (node.type === "orderedList" ? "#" : "*");
  return (node.content ?? []).map(({ content = [] }) => {
    const texts: string[] = [];
    let separator = "\n";
    let lines: string[] = [];
    let hasText = content[0]?.type === "paragraph" && inline(content[0].content ?? []) !== "";
    const endParagraph = () => {
      if (lines.length > 0) texts.push(join(lines, separator));
      lines = [];
    };
    for (const child of content) {
      if (child.type === "paragraph") {
        const more = linesOf(child.content ?? []);
        if (lines.length > 0 && more.length > 0) lines.push("");
        for (const line of more) lines.push(line);
        continue;
      }
      endParagraph();
      const isList = child.type.endsWith("List");
      const text = isList ? list(child, marker) : block(child);
      if (text) texts.push(text);
      if (child === content[0]) hasText = text !== "" && !isList;
      // From there on, Jira may read a new line as a new paragraph.
      if (child.type === "codeBlock" || child.type === "mediaSingle") separator = SPACED_BREAK;
    }
    endParagraph();
    const first = hasText ? texts.shift()! : "";
    // With nothing but spaces in its first line, Jira would drop an item, or give its place to the list in it.
    return [`${marker} ${first.trim() ? first : BLANK + first}`, ...texts].join("\n");
  }).join("\n");
}

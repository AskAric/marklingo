// Checks Markdown that was made of a document from Jira. The writer says what it had to change, and only that may
// differ. So this reads the document in its own way, and asks the writer for nothing but its warnings.
import type { Link, Nodes, Root, RootContent } from "mdast";
import { isCode, TEXT_COLOR } from "../adf/adf.ts";
import type { AdfMark, AdfNode } from "../adf/adf.ts";
import { ICONS } from "../adf/icons.ts";
import { parseMarkdown } from "../gfm/parse.ts";
import { resolve } from "../gfm/resolve.ts";
import { isMadeLink } from "../gfm/warnings.ts";
import type { Warning } from "../gfm/warnings.ts";
import { link } from "./blocks.ts";
import { textOf } from "./kept.ts";
import { ofAdf, ofMarkdown, same } from "./meaning.ts";
import type { Meaning, Tolerated } from "./meaning.ts";

const NOTHING: Tolerated = new Set();
/** Jira has a sign where GFM has a checkbox. */
const CHECKBOX: Tolerated = new Set(["checkbox"]);

/** Whether the tree of a block means what Jira shows. Only what there is a warning of may differ. */
export function meansTheSame(block: AdfNode, tree: RootContent[], warnings: Warning[]): boolean {
  // With any other warning, what is left is no longer what Jira shows.
  if (!warnings.every(isMadeLink)) return true;
  // An address that is only text in Jira is a link in Markdown.
  const hasLinks = warnings.length === 0;
  return holds(() => same(ofAdf(blocks([block], hasLinks)), meaningOf({ type: "root", children: tree }, hasLinks), CHECKBOX));
}

/** Whether the Markdown is read as the tree it was written from, and has all of the text that is in Jira. */
export function isReadAs(markdown: string, tree: Root, document: AdfNode[]): boolean {
  return holds(() => {
    const read = meaningOf(parseMarkdown(markdown));
    return same(meaningOf(tree), read, NOTHING) && keepsTexts(document, read);
  });
}

function holds(check: () => boolean): boolean {
  try {
    return check();
  } catch (error) {
    // Too deep for the stack. Whoever asks has an answer to that.
    if (error instanceof RangeError) throw error;
    return false;
  }
}

/** Every sign of every text shows, in the same order. In Jira no sign is markup, so all of them count but spaces and what has no look. */
function keepsTexts(document: AdfNode[], shown: Meaning[]): boolean {
  const text = shown.map(textOf).join("");
  let at = 0;
  const keeps = (node: AdfNode): boolean =>
    [...(node.text ?? "").replaceAll(/[\p{C}\p{Z}]/gu, "")].every(sign => (at = text.indexOf(sign, at) + sign.length) >= sign.length) && (node.content ?? []).every(keeps);
  return document.every(keeps);
}

/* What Jira shows, in the few nodes that `ofAdf` knows. It throws for any other, so nothing is passed over here. */

/** The attributes that can be seen. The writer has a warning for every other one that is set. */
const SHOWN: Record<string, string> = { heading: "level", orderedList: "order" };

function simple(node: AdfNode, hasLinks: boolean): AdfNode[] {
  const { type, text, attrs = {}, content = [] } = node;
  const marks = (node.marks ?? []).flatMap(mark => simpleMark(mark, hasLinks));
  switch (type) {
    case "text":
      // A line ending that is no node of its own is a space, also in code.
      return [{ type, text: text!.replace(/[ \t]*[\r\n]+[ \t]*/g, " "), marks }];
    case "codeBlock":
      return [{ type, attrs: { language: attrs.language }, content: content.map(({ type, text }) => ({ type, text })) }];
    case "emoji":
      return [{ type: "text", text: ICONS[String(attrs.shortName)] ?? String(attrs.text), marks }];
    case "media": {
      const href = node.marks?.find(mark => mark.type === "link")?.attrs?.href;
      return [{ type: "mediaSingle", content: [{ type, attrs: { type: "external", url: attrs.url, alt: described(attrs.alt, href) } }] }];
    }
    case "mediaSingle":
    case "mediaGroup":
      return content.flatMap(child => simple(child, hasLinks));
    case "taskList":
      return [{ type: "bulletList", content: tasks(content, hasLinks) }];
    case "table":
      return [{ type, content: content.map((row, i) => ({ type: row.type, content: (row.content ?? []).map(cell => cellOf(cell, i === 0, hasLinks)) })) }];
    case "blockquote":
    case "bulletList":
    case "listItem":
      return [{ type, content: blocks(content, hasLinks) }];
    default:
      return [{ type, ...(SHOWN[type] && attrs[SHOWN[type]] != null && { attrs: { [SHOWN[type]]: attrs[SHOWN[type]] } }), content: joinedCode(content.flatMap(child => simple(child, hasLinks))) }];
  }
}

/** Text that stands where a block should is a paragraph. */
const blocks = (nodes: AdfNode[], hasLinks: boolean): AdfNode[] => nodes.flatMap(node => simple(node, hasLinks)).map(node => (isInLine(node) ? { type: "paragraph", content: [node] } : node));
const isInLine = ({ type }: AdfNode) => type === "text" || type === "hardBreak";

/** Nobody sees whether a cell without text is one of the header. */
function cellOf({ type, content = [] }: AdfNode, isFirst: boolean, hasLinks: boolean): AdfNode {
  const inside = blocks(content, hasLinks);
  const isEmpty = inside.every(({ type, content = [] }) => type === "paragraph" && content.every(isBlank));
  return { type: isEmpty ? (isFirst ? "tableHeader" : "tableCell") : type, content: inside };
}

const isBlank = ({ type, text = "" }: AdfNode) => type === "hardBreak" || !/[^ \t\r\n\f\u200b]/.test(text);

/** A space in code has no look of its own, so it is one with the code next to it. */
function joinedCode(nodes: AdfNode[]): AdfNode[] {
  return nodes.map((node, i) => {
    if (!isCode(node) || !isBlank(node)) return node;
    const next = [nodes[i - 1], nodes[i + 1]].find(other => other && isCode(other) && !isBlank(other));
    return next ? { ...node, marks: next.marks } : node;
  });
}

/** A list in a list of tasks belongs to the task before it. */
function tasks(nodes: AdfNode[], hasLinks: boolean): AdfNode[] {
  const items: AdfNode[] = [];
  for (const node of nodes) {
    const content = (node.content ?? []).flatMap(child => simple(child, hasLinks));
    if (node.type === "taskList") {
      const list = simple(node, hasLinks);
      if (items.length > 0) items.at(-1)!.content!.push(...list);
      else items.push({ type: "listItem", content: list });
      continue;
    }
    const sign: AdfNode = { type: "text", text: node.attrs?.state === "DONE" ? "☑ " : "☐ " };
    const [first, ...others] = content;
    items.push({ type: "listItem", content: first?.type === "paragraph" ? [{ ...first, content: [sign, ...first.content!] }, ...others] : [{ type: "paragraph", content: [sign, ...content] }] });
  }
  return items;
}

function simpleMark({ type, attrs }: AdfMark, hasLinks: boolean): AdfMark[] {
  if (type === "textColor" && String(attrs?.color).toLowerCase() === TEXT_COLOR) return [];
  if (type === "link") return hasLinks ? [{ type, attrs: { href: attrs?.href } }] : [];
  return [type === "subsup" ? { type, attrs: { type: attrs?.type } } : type === "textColor" ? { type, attrs } : { type }];
}

/* What the Markdown shows. */

const meaningOf = (root: Root, hasLinks = true): Meaning[] => ofMarkdown(resolve({ ...root, children: root.children.flatMap(node => known(node, hasLinks)) as RootContent[] }), "break");

/** The tree in the nodes that `ofMarkdown` knows. */
function known(node: Nodes, hasLinks: boolean): Nodes[] {
  // What the writer spells itself: a tag, or a sign by its number.
  if ((node.type as string) === "asIs") {
    const { value } = node as unknown as { value: string };
    const code = /^&#x([\dA-F]+);$/.exec(value)?.[1];
    return [code ? { type: "text", value: String.fromCodePoint(parseInt(code, 16)) } : { type: "html", value }];
  }
  if (node.type === "link" && node.children.length === 1 && node.children[0].type === "image") return [{ ...node.children[0], alt: described(node.children[0].alt, (node as Link).url) }];
  if (!("children" in node)) return [node];
  const children = node.children.flatMap(child => known(child, hasLinks));
  return node.type === "link" && !hasLinks ? children : [{ ...node, children } as Nodes];
}

/** `ofMarkdown` has no word for an image that is a link. Here that is a part of the description. */
const described = (alt: unknown, href: unknown) => `${alt ?? ""}${href === undefined ? "" : ` ${link(String(href))}`}`;

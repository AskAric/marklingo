import type { List, Nodes, PhrasingContent, Root, RootContent, Table } from "mdast";
import { isComment, isLineBreak } from "../gfm/html.ts";
import type { Newline } from "../gfm/source.ts";
import { INVISIBLE, isBlank, trim } from "../util/spaces.ts";
import { codeBlock, hardBreak, isCode, isLinkable, merge, node, paragraph, text } from "./adf.ts";
import type { AdfMark, AdfNode } from "./adf.ts";

const MARKS = {
  strong: { type: "strong" }, emphasis: { type: "em" }, delete: { type: "strike" }, underline: { type: "underline" },
  subscript: { type: "subsup", attrs: { type: "sub" } }, superscript: { type: "subsup", attrs: { type: "sup" } },
};

/**
 * Spells a Markdown tree in the nodes of ADF. Blocks may stand anywhere and code may have any
 * formatting, also where ADF itself does not allow it. Throws at what has no node at all.
 */
export function toAdf(root: Root, newline: Newline): AdfNode[] {
  return blocks(root.children, newline);
}

/** Takes the formatting off code. ADF allows it nothing but a link. */
export function withPlainCode(nodes: AdfNode[]): AdfNode[] {
  return merge(nodes.map(node => {
    if (node.content) return { ...node, content: withPlainCode(node.content) };
    if (!isCode(node)) return node;
    return { ...node, marks: node.marks?.filter(mark => mark.type === "code" || mark.type === "link") };
  }));
}

function blocks(nodes: RootContent[], newline: Newline): AdfNode[] {
  return nodes.flatMap(node => block(node, newline));
}

function block(child: RootContent, newline: Newline): AdfNode[] {
  switch (child.type) {
    case "paragraph":
      return paragraphs(inline(child.children, newline));
    case "heading":
      return filled(node("heading", inline(child.children, newline), { level: child.depth }));
    case "code":
      return [codeBlock(child.value, child.lang)];
    case "thematicBreak":
      return [{ type: "rule" }];
    case "list":
      return [list(child, newline)];
    case "blockquote":
      return filled(node("blockquote", blocks(child.children, newline)));
    case "table":
      return [table(child, newline)];
    case "definition":
      return [];
    case "html":
      if (isComment(child.value) || isLineBreak(child.value)) return [];
      break;
  }
  throw new Error(`No node for ${child.type}`);
}

function list({ ordered, start, children }: List, newline: Newline): AdfNode {
  const items = children.map(item => {
    const content = blocks(item.children, newline);
    if (item.checked != null) return node("listItem", withLabel(item.checked ? "☑ " : "☐ ", content));
    return node("listItem", content.length > 0 && !content[0].type.endsWith("List") ? content : [paragraph([]), ...content]);
  });
  return node(ordered ? "orderedList" : "bulletList", items, ordered && start !== 1 && start != null ? { order: start } : undefined);
}

/** Where GitHub stops to fill in the cells that rows do not have. A wide header over many short rows can ask for millions with little text. */
const MOST_MISSING_CELLS = 0x80000;

function table({ children }: Table, newline: Newline): AdfNode {
  // GFM leaves out the cells that the header does not have.
  const width = children[0].children.length;
  const missing = children.reduce((count, row) => count + Math.max(width - row.children.length, 0), 0);
  if (missing > MOST_MISSING_CELLS) throw new Error("Too many cells to fill in");
  return node("table", children.map((row, i) => node("tableRow", Array.from({ length: width }, (_, j) => {
    const content = paragraphs(inline(row.children[j]?.children ?? [], newline));
    return node(i === 0 ? "tableHeader" : "tableCell", content.length > 0 ? content : [paragraph([])]);
  }))));
}

/** A paragraph, cut in two by every image in it, which needs a line of its own. */
function paragraphs(content: AdfNode[]): AdfNode[] {
  const images = content.flatMap(({ type }, i) => (type === "mediaSingle" ? [i] : []));
  if (images.length === 0) return filled(paragraph(content));
  return [...images, content.length].flatMap((at, i) => [...filled(paragraph(trimLine(content.slice(i > 0 ? images[i - 1] + 1 : 0, at)))), ...content.slice(at, at + 1)]);
}

/** Leaves out the spaces and line breaks at both ends. */
function trimLine(line: AdfNode[]): AdfNode[] {
  const shows = ({ text = "" }: AdfNode) => !isBlank(text);
  return line.slice(line.findIndex(shows), line.findLastIndex(shows) + 1)
    .map((node, i, all) => (node.text ? { ...node, text: trim(node.text, INVISIBLE, { start: i === 0, end: i === all.length - 1 }) } : node));
}

const inline = (nodes: PhrasingContent[], newline: Newline) => merge(phrases(nodes, [], newline));

function phrases(nodes: PhrasingContent[], marks: AdfMark[], newline: Newline): AdfNode[] {
  return nodes.flatMap((phrase): AdfNode[] => {
    switch (phrase.type) {
      case "text":
        return phrase.value.split(/\r?\n/).flatMap((line, i, { length }) => [
          ...(i > 0 ? [newline === "break" ? hardBreak : text(" ", marks)] : []),
          text(trim(line, " \t", { start: i > 0, end: i < length - 1 }), marks),
        ]);
      case "strong":
      case "emphasis":
      case "delete":
      case "underline":
      case "subscript":
      case "superscript":
        return phrases(phrase.children, withMark(marks, MARKS[phrase.type]), newline);
      case "inlineCode":
        return [text(phrase.value.replace(/\r?\n/g, " "), withMark(marks, { type: "code" }))];
      case "break":
        return [hardBreak];
      case "link": {
        // With nothing to see in it, it is no link.
        const shows = (part: AdfNode) => part.type === "mediaSingle" || /[^\s\u200b]/.test(part.text ?? "");
        // A browser would read a backslash as a slash. CommonMark writes it like this.
        const label = phrases(phrase.children, withMark(marks, { type: "link", attrs: { href: phrase.url.replaceAll("\\", "%5C") } }), newline);
        if (!label.some(shows)) return phrases(phrase.children, marks, newline);
        if (!isLinkable(phrase.url)) break;
        return label;
      }
      case "image": {
        if (!/^http/i.test(phrase.url) || !isLinkable(phrase.url)) break;
        const attrs = { type: "external", url: phrase.url.replaceAll("\\", "%5C"), ...(phrase.alt && { alt: phrase.alt }) };
        return [node("mediaSingle", [{ type: "media", attrs }], { layout: "center" })];
      }
      case "html":
        if (isComment(phrase.value)) return [];
        if (isLineBreak(phrase.value)) return [hardBreak];
        break;
    }
    throw new Error(`No node for ${(phrase as Nodes).type}`);
  });
}

const ORDER = ["link", "strong", "em", "strike", "underline", "subsup", "code"];

function withMark(marks: AdfMark[], mark: AdfMark): AdfMark[] {
  if (marks.some(m => m.type === mark.type)) return marks;
  return [...marks, mark].sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
}

function filled(node: AdfNode): AdfNode[] {
  return node.content!.length > 0 ? [node] : [];
}

function withLabel(label: string, content: AdfNode[]): AdfNode[] {
  const [head, ...rest] = content;
  if (head?.type !== "paragraph") return [paragraph([text(label)]), ...content];
  const line = head.content!;
  const first = line.find(({ text = "" }) => !isBlank(text));
  return [paragraph(merge([text(label), ...(first ? line.slice(line.indexOf(first)) : [])])), ...rest];
}

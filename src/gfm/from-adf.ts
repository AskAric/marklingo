import type { BlockContent, Heading, ListItem, Paragraph, PhrasingContent, RootContent, TableCell } from "mdast";
import { hardBreak, isCode, isLinkable, merge, node as nodeOf, paragraph, text, TEXT_COLOR } from "../adf/adf.ts";
import type { AdfMark, AdfNode } from "../adf/adf.ts";
import { ICONS } from "../adf/icons.ts";
import { SPACES, trim } from "../util/spaces.ts";
import { cutAtAddresses } from "./bare.ts";
import { DONE } from "./tasks.ts";
import { warningOf } from "./warnings.ts";
import type { Warn, Warning } from "./warnings.ts";
import { MARKS, nest, writeMarkdown } from "./write.ts";

/** A block from Jira in the nodes of Markdown, and what had to be changed for that. */
export type Written = { tree: Block[]; warnings: Warning[] };

export function treeOf(node: AdfNode): Written {
  const warnings: Warning[] = [];
  const writer = new Writer((name, source, kind) => {
    const [last, one] = [warnings.at(-1), warningOf(name, source, kind)];
    // An image has a width and a height, but only one size.
    if (last?.reason !== one.reason || last.source !== source) warnings.push(one);
  });
  return { tree: writer.blocks([node]), warnings };
}

/** The text of every block that has some. It takes no stack, so it works for blocks of any depth. */
export function textsOf(nodes: AdfNode[]): string[] {
  const texts: string[] = [];
  const open = nodes.toReversed();
  let isInLine = false;
  while (open.length > 0) {
    const node = open.pop()!;
    const { type, text = type === "hardBreak" ? " " : wordsOf(node), content } = node;
    if (text) texts.push(isInLine ? texts.pop() + text : text);
    isInLine = INLINE.has(type) && (isInLine || text !== "") && INLINE.has(open.at(-1)?.type ?? "");
    open.push(...(content ?? []).toReversed());
  }
  return texts.map(text => text.replaceAll(/\s+/g, " ").trim()).filter(Boolean);
}

/** Only the text, with a paragraph for each block. */
export const plainTree = (nodes: AdfNode[]): Paragraph[] => textsOf(nodes).map(value => ({ type: "paragraph", children: [{ type: "text", value }] }));

/** What to call a part in a warning. */
export const sourceOf = (node: AdfNode): string => textsOf([node]).join("\n");

/** What stands in a line. */
const INLINE = new Set(["text", "hardBreak", "emoji", "mention", "date", "status", "placeholder", "inlineExtension", "inlineCard", "mediaInline"]);
/** Icons that have an emoji of the same shape, but not of the same color. */
const LIKE_ICONS: Record<string, string> = { ":light_bulb_off:": "💡", ":red_star:": "⭐", ":green_star:": "⭐", ":blue_star:": "⭐" };

/** An icon may have any name, also `constructor`, which every object has. */
const named = (icons: Record<string, string>, name: string) => (Object.hasOwn(icons, name) ? icons[name] : undefined);

/** The attributes that are written, and those nobody sees. */
const KNOWN = new Set(["level", "language", "order", "state", "href", "url", "alt", "text", "type", "id", "localId", "uniqueId", "collection", "occurrenceKey", "widthType"]);
/** Marks that nobody sees. */
const UNSEEN = new Set(["dataConsumer", "fragment"]);
/** Values that change nothing. 200 by 183 is what Atlassian's parser says of an image without a size. */
const PLAIN: Record<string, unknown> = { colspan: 1, rowspan: 1, "mediaSingle layout": "center", "media width": 200, "media height": 183 };

/** The box of a task, where it can only be text. */
const boxOf = (isDone: boolean) => (isDone ? "[x]" : "[ ]");
/** GitHub takes a task with `[x]` anywhere in its first line for done. */
const isReadAsDone = (isDone: boolean, children: PhrasingContent[]) => isDone || DONE.test(writeMarkdown({ type: "root", children: [{ type: "paragraph", children }] }).split("\n", 1)[0]);
/** GitHub knows a task only by a marker at the start of its line. So there is none in a quote, or after another marker, as in `- - [x] a`. */
type Place = "line" | "marker" | "quote";

type Block = RootContent & BlockContent;
/** Whether the text of a cell is bold where it says so, everywhere, or nowhere, because a header is bold already. */
type Bold = "own" | "all" | "none";

class Writer {
  private readonly warn: Warn;

  constructor(warn: Warn) {
    this.warn = warn;
  }

  blocks(nodes: AdfNode[], place: Place = "line"): Block[] {
    const out: Block[] = [];
    for (const node of nodes.flatMap(node => this.simplify(node))) out.push(...this.block(node, place === "marker" && out.length > 0 ? "line" : place));
    return out;
  }

  /** Warns of what is set on a node or mark and has no place in Markdown. */
  private checkLook({ type, attrs = {}, ...rest }: AdfNode | AdfMark, source: () => string) {
    if ("marks" in rest) for (const { type } of rest.marks ?? []) if (!UNSEEN.has(type)) this.warn(type, source());
    for (const [name, value] of Object.entries(attrs)) {
      if (KNOWN.has(name) || name.startsWith("__")) continue;
      if (value == null || ["", false, "default", PLAIN[name], PLAIN[`${type} ${name}`]].includes(value as string)) continue;
      this.warn(`${type} ${name}`, source());
    }
  }

  /** Spells a block that Markdown does not have in those it has. */
  private simplify(node: AdfNode): AdfNode[] {
    const { type, content = [] } = node;
    switch (type) {
      case "paragraph":
      case "heading":
      case "codeBlock":
      case "rule":
      case "bulletList":
      case "orderedList":
      case "blockquote":
      case "table":
        this.checkLook(node, () => sourceOf(node));
        return [node];
      case "mediaSingle":
      case "mediaGroup": {
        const hasImage = content.some(isImage);
        const { marks = [], ...rest } = node;
        const links = marks.filter(mark => mark.type === "link");
        // A link on it is one on the image in it.
        if (links.length > 0) return this.simplify({ ...rest, marks: marks.filter(mark => mark.type !== "link"), content: content.map(child => (child.type === "media" ? { ...child, marks: [...(child.marks ?? []), ...links] } : child)) });
        if (hasImage) this.checkLook(node, () => sourceOf(node));
        // Files stand next to each other, but every image has a line of its own.
        return !hasImage && content.every(child => child.type === "media") ? [paragraph(content)] : content.flatMap(child => this.simplify(child));
      }
      case "taskList":
        this.checkLook(node, () => sourceOf(node));
        return [nodeOf("bulletList", this.taskItems(content))];
      case "decisionList":
        this.warn(type, sourceOf(node));
        return [nodeOf("bulletList", content.map(item => nodeOf("listItem", [paragraph(item.content ?? [])])))];
      case "panel":
        this.warn(type, sourceOf(node));
        return [nodeOf("blockquote", content)];
      case "blockCard":
      case "embedCard":
      case "media":
        return [paragraph([node])];
      default:
        if (INLINE.has(type)) return [paragraph([node])];
        this.warn(type, sourceOf(node), "unsupported");
        return [paragraph([text(wordsOf(node))]), ...(content.some(child => INLINE.has(child.type)) ? [paragraph(content)] : content.flatMap(child => this.simplify(child)))];
    }
  }

  /** Tasks as items of a list. In ADF, a list in a list stands next to the task it belongs to. */
  private taskItems(nodes: AdfNode[]): AdfNode[] {
    const items: AdfNode[] = [];
    for (const node of nodes) {
      const content = node.content ?? [];
      if (node.type === "taskList") {
        const last = items.pop();
        items.push(nodeOf("listItem", [...(last?.content ?? []), node], last?.attrs));
        continue;
      }
      this.checkLook(node, () => sourceOf(node));
      // A `taskItem` holds text, and a `blockTaskItem` blocks.
      const [first, ...rest] = content[0]?.type === "paragraph" || (content.length > 0 && node.type === "blockTaskItem") ? content : [paragraph(content)];
      const blocks = this.simplify(first);
      items.push(nodeOf("listItem", [...(blocks[0]?.type === "paragraph" ? [] : [paragraph([])]), ...blocks, ...rest], { __isDone: node.attrs?.state === "DONE" }));
    }
    return items;
  }

  private block(node: AdfNode, place: Place): Block[] {
    const content = node.content ?? [];
    switch (node.type) {
      case "paragraph":
        return paragraphOf(this.inline(content));
      case "heading": {
        const children = inOneLine(this.inline(content));
        return children.length > 0 ? [{ type: "heading", depth: Number(node.attrs?.level) as Heading["depth"], children }] : [];
      }
      case "codeBlock":
        return [{ type: "code", lang: node.attrs?.language ? String(node.attrs.language) : null, value: textIn(node) }];
      case "rule":
        return [{ type: "thematicBreak" }];
      case "bulletList":
      case "orderedList": {
        const ordered = node.type === "orderedList";
        let start = Number(node.attrs?.order ?? 1);
        // Markdown reads nine digits at most.
        if (!Number.isInteger(start) || start < 0 || start + content.length > 1e9) {
          this.warn("orderedList order", sourceOf(node));
          start = 1;
        }
        return [{ type: "list", ordered, start: ordered ? start : null, spread: false, children: content.map((item, i) => this.item(item, place === "marker" && i > 0 ? "line" : place)) }];
      }
      case "blockquote":
        return [{ type: "blockquote", children: this.blocks(content, "quote") }];
      case "table":
        return this.table(node);
      default:
        throw new Error(`No Markdown for ${node.type}`);
    }
  }

  private item(item: AdfNode, place: Place): ListItem {
    this.checkLook(item, () => sourceOf(item));
    const { attrs, content = [] } = item;
    if (attrs?.__isDone === undefined) return { type: "listItem", spread: false, children: this.blocks(content, place === "quote" ? place : "marker") };
    const isDone = attrs.__isDone as boolean;
    const [head, ...rest] = content;
    const line = this.inline(head.content ?? []);
    // Markdown has no checkbox without text next to it.
    const isTask = place === "line" && line.length > 0 && line[0].type !== "break" && isReadAsDone(isDone, line) === isDone;
    if (!isTask) {
      this.warn(line.length > 0 ? "taskItem" : "emptyTask", sourceOf(head));
      line.unshift({ type: "text", value: boxOf(isDone) + (line.length > 0 ? " " : "") });
    }
    return { type: "listItem", spread: false, checked: isTask ? isDone : null, children: [...paragraphOf(line), ...this.blocks(rest, place === "quote" ? place : "line")] };
  }

  /** A Markdown table always has a header, so one without gets an empty one. */
  private table(table: AdfNode): Block[] {
    const rows = table.content ?? [];
    for (const node of rows.flatMap(row => [row, ...(row.content ?? [])])) this.checkLook(node, () => sourceOf(node));
    const grid = gridOf(rows);
    if (!grid) {
      this.warn("largeTable", sourceOf(table));
      return plainTree([table]) as Block[];
    }
    const hasHeader = grid[0].some(cell => cell?.type === "tableHeader");
    if (!hasHeader) this.warn("noHeader", textsOf(rows).join("\n"));
    const cells = grid.map((row, i) => row.map((cell): TableCell => {
      const wasHeader = cell?.type === "tableHeader";
      const isHeader = hasHeader && i === 0;
      const children = this.cell(cell?.content ?? [], isHeader ? "none" : wasHeader ? "all" : "own");
      if (children.length > 0 && wasHeader !== isHeader) this.warn(isHeader ? "cellInHeader" : "headerInBody", sourceOf(cell!));
      return { type: "tableCell", children: inOneLine(children) };
    }));
    if (!hasHeader) cells.unshift(grid[0].map(() => ({ type: "tableCell", children: [] })));
    return [{ type: "table", children: cells.map(children => ({ type: "tableRow", children })) }];
  }

  /** A cell is one line of Markdown, so its blocks become lines with breaks between them. */
  private cell(nodes: AdfNode[], bold: Bold): PhrasingContent[] {
    const out: PhrasingContent[] = [];
    let before = "";
    for (const node of nodes.flatMap(node => this.simplify(node))) {
      const line = this.cellLine(node, bold);
      if (line.length === 0) continue;
      if (before) out.push({ type: "break" });
      // As everywhere, there is an empty line between two paragraphs.
      if (before === "paragraph" && node.type === "paragraph") out.push({ type: "break" });
      out.push(...line);
      before = node.type;
    }
    return out;
  }

  private cellLine(node: AdfNode, bold: Bold): PhrasingContent[] {
    const { type, attrs = {}, content = [] } = node;
    if (type !== "paragraph") this.warn(`${type} in a cell`, sourceOf(node));
    switch (type) {
      case "paragraph":
      case "heading":
        return this.inline(content, bold);
      case "codeBlock":
        return this.inline(textIn(node).split("\n").flatMap(line => [hardBreak, text(line, [{ type: "code" }])]).slice(1), "own");
      case "bulletList":
      case "orderedList":
        return joined(content.map((item, i) => {
          const label = type === "bulletList" ? "• " : `${Number(attrs.order ?? 1) + i}. `;
          const isDone = item.attrs?.__isDone as boolean | undefined;
          const line = this.cell(item.content ?? [], bold);
          if (isDone !== undefined && !sourceOf(item.content![0])) this.warn("emptyTask", sourceOf(item));
          return [{ type: "text", value: label + (isDone === undefined ? "" : `${boxOf(isDone)} `) }, ...line];
        }));
      case "table":
        return joined(content.flatMap(row => row.content ?? []).map(cell => this.cell(cell.content ?? [], bold)));
      default:
        return this.cell(content, bold);
    }
  }

  /** `bold` is for a line in a table. */
  private inline(content: AdfNode[], bold?: Bold): PhrasingContent[] {
    const simple = content.flatMap(node => this.simplifyInline(node));
    const nodes = joinCode(merge(bold ? this.forCell(simple, bold) : simple)).flatMap(node => this.linkAddresses(node));
    return isBlank(nodes) ? [] : nest(trimLines(nodes));
  }

  private forCell(nodes: AdfNode[], bold: Bold): AdfNode[] {
    const strong = bold === "all" ? [{ type: "strong" }] : [];
    const inBold = bold === "own" ? nodes : nodes.map(node => (node.type === "text" ? { ...node, marks: [...(node.marks ?? []).filter(mark => mark.type !== "strong"), ...strong] } : node));
    // Only now it is clear which code stands next to each other, and becomes one.
    return merge(inBold).map(node => {
      if (!isCode(node) || !node.text!.includes("\\|")) return node;
      // In a table, code cannot show a backslash before a bar.
      this.warn("codeInCell", node.text!);
      return { ...node, marks: node.marks!.filter(mark => mark.type !== "code") };
    });
  }

  /** Reduces what stands in a line to text, line breaks and images. */
  private simplifyInline(node: AdfNode): AdfNode[] {
    const { type, attrs = {}, content = [] } = node;
    if (type === "hardBreak") return [hardBreak];
    const marks = this.marksOf(node);
    // A renderer may show a line ending as a space or as a line break.
    const shown = (value: unknown, all = marks) => [text(String(value ?? "").replace(/(?<![ \t])[ \t]*\n[ \t\n]*/g, " "), all)];
    if (type === "text") return shown(node.text);
    if (type === "emoji") {
      const name = String(attrs.shortName ?? "");
      const same = named(ICONS, name) ?? (/^:.*:$/.test(String(attrs.text || "::")) ? undefined : attrs.text);
      if (!same) this.warn(named(LIKE_ICONS, name) ? "iconColor" : type, name || type);
      return shown(same ?? named(LIKE_ICONS, name) ?? name);
    }
    if (isImage(node)) {
      this.checkLook({ type, attrs }, () => sourceOf(node));
      return [{ type: "image", attrs, marks: marks.filter(mark => mark.type === "link") }];
    }
    if (type === "media" || type === "mediaInline") {
      const name = String(attrs.alt || attrs.id || attrs.url || type);
      this.warn("attachment", name);
      return shown(`[${name}] `);
    }
    this.warn(type, sourceOf(node), "unsupported");
    switch (type) {
      case "inlineCard":
      case "blockCard":
      case "embedCard": {
        const { data = {}, url = data.url ?? "" } = attrs as { data?: { url?: string }; url?: string };
        return shown(wordsOf(node), [...this.marksOf(text(url, [{ type: "link", attrs: { href: url } }])), ...marks]);
      }
      default:
        return [...shown(wordsOf(node)), ...content.flatMap(child => this.simplifyInline(child))];
    }
  }

  /** The marks that Markdown has too, always in the same order. */
  private marksOf({ marks = [], text = "" }: AdfNode): AdfMark[] {
    const kept = marks.flatMap((mark): AdfMark[] => {
      const { attrs } = mark;
      const type = mark.type === "subsup" ? String(attrs?.type) : mark.type;
      if (type === "textColor" && String(attrs?.color).toLowerCase() === TEXT_COLOR) return [];
      if (UNSEEN.has(type)) return [];
      const href = String(attrs?.href ?? "");
      if (type === "link" && !isLinkable(href)) {
        this.warn(type, href || text);
        return [];
      }
      if (MARKS.includes(type)) this.checkLook(mark, () => text);
      else this.warn(type, text);
      // The same address, but a bar would end a cell.
      return [type === "link" ? { type, attrs: { href: href.replaceAll("|", "%7C") } } : { type }];
    });
    return MARKS.flatMap(type => kept.find(mark => mark.type === type) ?? []);
  }

  /** Many GFM renderers make a link of every address in a text, however it is escaped. So it is one, and ends where it should. */
  private linkAddresses(node: AdfNode): AdfNode[] {
    if (node.type !== "text" || node.marks?.some(mark => mark.type === "link" || mark.type === "code")) return [node];
    return cutAtAddresses(node.text!).map(({ value, href }) => {
      if (href === undefined) return { ...node, text: value };
      this.warn("address", value);
      return { ...node, text: value, marks: [{ type: "link", attrs: { href } }, ...(node.marks ?? [])] };
    });
  }
}

/* Documents from Jira. */

const isImage = ({ type, attrs }: AdfNode) => type === "media" && /^http/i.test(String(attrs?.url)) && isLinkable(String(attrs!.url));
/** Ordinary spaces run together, and a zero-width one shows nothing. Others show, such as the wide one of Chinese text. */
const isBlank = (nodes: AdfNode[]) => nodes.every(({ type, text }) => type === "hardBreak" || (type === "text" && !/[^ \t\r\n\f\u200b]/.test(text!)));
const textIn = (node: AdfNode): string => node.text ?? (node.content ?? []).map(textIn).join("");
/** What a node says itself, besides what is in it. */
function wordsOf({ type, attrs }: AdfNode): string {
  attrs ??= {};
  switch (type) {
    case "mention":
      return String(attrs.text || `@${String(attrs.id ?? "").replace(/^accountid:/, "")}`);
    case "date": {
      const date = new Date(Number(attrs.timestamp));
      return Number.isNaN(date.getTime()) ? String(attrs.timestamp ?? "") : date.toISOString().slice(0, 10);
    }
    case "emoji":
      return String(attrs.text || (attrs.shortName ?? ""));
    case "inlineCard":
    case "blockCard":
    case "embedCard": {
      const { url, name } = (attrs.data ?? {}) as { url?: string; name?: string };
      return String(name ?? attrs.url ?? url ?? "");
    }
    default:
      return ["title", "text", "alt", "url"].map(name => attrs[name]).filter(Boolean).join(" ");
  }
}

/** How many cells of a table may be empty. Markdown writes out each of them, and one merged cell can ask for millions. */
const MOST_EMPTY_CELLS = 0x8000;

/** How many places a cell takes. Anything but a whole number from 1 on is one place: with `NaN` or less than nothing, the empty cells could not be counted. */
function placesOf(span: unknown): number {
  const places = Number(span ?? 1);
  return Number.isInteger(places) && places > 0 ? places : 1;
}

/** The cells of a table where they stand. One that takes several places has nothing at the others. Nothing if too many are empty. */
function gridOf(rows: AdfNode[]): (AdfNode | undefined)[][] | undefined {
  const grid: (AdfNode | undefined)[][] = rows.length > 0 ? rows.map(() => []) : [[]];
  let empty = 0;
  for (const [y, { content = [] }] of rows.entries()) {
    let x = 0;
    for (const cell of content) {
      while (x in grid[y]) x++;
      const [width, height] = [cell.attrs?.colspan, cell.attrs?.rowspan].map(placesOf);
      const lines = grid.slice(y, y + height);
      // Known before it is filled in, as that alone can take all memory.
      empty += width * lines.length - 1;
      if (empty > MOST_EMPTY_CELLS) return undefined;
      for (const line of lines) for (let i = x; i < x + width; i++) line[i] = undefined;
      grid[y][x] = cell;
    }
  }
  const width = grid.reduce((most, row) => Math.max(most, row.length), 1);
  if (rows.reduce((count, { content = [] }) => count + width - content.length, 0) > MOST_EMPTY_CELLS) return undefined;
  return grid.map(row => Array.from({ length: width }, (_, x) => row[x]));
}

/** Drops the ordinary spaces at both ends of every line, and the empty lines at the end. Those at the start stay, but not what stands in them. */
function trimLines(nodes: AdfNode[]): AdfNode[] {
  const trimStarts = (nodes: AdfNode[], edge: "start" | "end") => {
    let isStart = true;
    return nodes.flatMap(node => {
      const text = isStart && node.text ? trim(node.text, SPACES, { start: edge === "start", end: edge === "end" }) : node.text;
      if (node.type === "text" && !text) return [];
      isStart = node.type === "hardBreak";
      return node.type === "text" ? [{ ...node, text }] : [node];
    });
  };
  const lines = trimStarts(trimStarts(nodes, "start").reverse(), "end").reverse();
  const text = lines.findIndex(node => !isBlank([node]));
  const start = lines.findLastIndex((node, i) => i < text && node.type === "hardBreak") + 1;
  return [...lines.slice(0, start).filter(node => node.type === "hardBreak"), ...lines.slice(start, lines.findLastIndex(node => node.type !== "hardBreak") + 1)];
}

/* Markdown. */

const paragraphOf = (children: PhrasingContent[]): Paragraph[] => (children.length > 0 ? [{ type: "paragraph", children }] : []);
/** A heading and a cell cannot go on in the next line. */
const inOneLine = (nodes: PhrasingContent[]) => nodes.map((node): PhrasingContent => (node.type === "break" ? { type: "html", value: "<br>" } : node));
const joined = (lines: PhrasingContent[][]) => lines.filter(line => line.length > 0).flatMap((line, i): PhrasingContent[] => (i > 0 ? [{ type: "break" }, ...line] : line));

/** Nobody sees what else a space is, so code of only spaces belongs to the code next to it. Alone, it is no more than a space. */
function joinCode(nodes: AdfNode[]): AdfNode[] {
  const hasLetters = (node: AdfNode | undefined) => !!node && isCode(node) && /\S/.test(node.text!);
  return merge(nodes.map((node, i) => {
    if (!isCode(node) || hasLetters(node)) return node;
    const next = [nodes[i - 1], nodes[i + 1]].find(hasLetters);
    return { ...node, marks: next ? next.marks : node.marks!.filter(mark => mark.type !== "code") };
  }));
}

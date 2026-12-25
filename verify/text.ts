// What there was to read is still there, in its order, and every part that is reported stands
// there as the Markdown it is, not changed in a single sign.
import type { Nodes, Paragraph, PhrasingContent, Root, RootContent, Text } from "mdast";
import type { AdfNode, Difference } from "../src/index.ts";

/** Spaces do not count. */
const signs = (text: string) => text.replaceAll(/[\s\u200b]/g, "");

/** Whether `source` stands there. Comments do not count. `codes` is what `codesIn` found. */
export const shows = (source: string, nodes: AdfNode[], codes: string[]): boolean =>
  [true, false].some(isHtml => signs(textIn(nodes)).includes(signs(withoutComments(source, isHtml, codes))));

/** Nobody was to see them. In HTML, a backslash in front of one means nothing. In code there are none, only text that looks like one. */
function withoutComments(text: string, isHtml: boolean, codes: string[]): string {
  const comment = isHtml ? /<!--(?:-?>|[^]*?--!?>)/ : /(?<=(?<!\\)(?:\\\\)*)<!--(?:-?>|[^]*?--!?>)/;
  return text.replaceAll(new RegExp(`(${codes.join("|") || "(?!)"})|${comment.source}`, "g"), (_, kept = "") => kept);
}

/** The Markdown of all code, images and definitions that have something in them that looks like a comment, such as `[a]: <!-- b -->`, as regular expressions. */
export function codesIn(node: Nodes, markdown: string): string[] {
  if ("children" in node) return node.children.flatMap(child => codesIn(child, markdown));
  if (!["code", "inlineCode", "image", "imageReference", "definition"].includes(node.type) || !node.position) return [];
  const source = markdown.slice(node.position.start.offset, node.position.end.offset).trimEnd(); // Without a fence at the end, it has its line end.
  // What is reported has fewer of the spaces and signs of the quotes around it.
  return source.includes("<!--") ? [source.split(/\n[\s>]*/).map(line => line.replaceAll(/[$()*+.?[\\\]^{|}]/g, "\\$&")).join("\\n[\\s>]*")] : [];
}

export function keepsText(meant: Nodes, shown: AdfNode[]): boolean {
  const text = textIn(shown);
  let at = 0;
  for (const letter of lettersIn(meant)) {
    at = text.indexOf(letter, at) + 1;
    if (at === 0) return false;
  }
  const all = [text, ...hrefsIn(shown)].join(" ");
  // `%ab` may be a letter in an address, and text next to one.
  return addressesIn(meant, false).every(address => letters(all).includes(letters(address)) || all.includes(address));
}

/**
 * What should show if everything is as it was meant, apart from the parts that are reported: the same tree with those parts as
 * plain text. Two parts of a line can be equal, and only one of them wrong. So there is a tree for every choice that has the text
 * that is `shown`.
 */
export function* leaving(root: Root, markdown: string, unsupported: Difference[], shown: AdfNode[]): Generator<Root> {
  // What becomes of the parts, in their order. After these, all are left that can be. That adds the other choices.
  const choices: Choice[][] = [[]];
  for (const choice of choices) {
    const tree = leavingSome(root, markdown, unsupported, shown, choice, choices);
    if (tree) yield tree;
  }
}

/** Left as text, left as a block of code, or not left. */
type Choice = "text" | "code" | "not";

function leavingSome(root: Root, markdown: string, unsupported: Difference[], shown: AdfNode[], choice: Choice[], choices: Choice[][]): Root | undefined {
  // How an image is described is not looked at here.
  const all = signs(textIn(shown, false));
  const inCode = shown.flatMap(({ type, content }) => (type === "codeBlock" ? [signs(textIn(content ?? []))] : []));
  const codes = codesIn(root, markdown);
  const made: Choice[] = [];
  let at = 0;
  const isNext = (text: string) => at <= all.length && all.startsWith(signs(text), at);
  const choose = (source: string, inText: boolean): Choice => {
    if (!isNext(source)) return "not";
    if (made.length >= choice.length) for (const other of !inText && inCode.includes(signs(source)) ? (["code", "not"] as const) : (["not"] as const)) choices.push([...made, other]);
    made.push(choice[made.length] ?? "text");
    return made.at(-1)!;
  };
  // Lines after the first may still have the markers of the quotes around them, and no more than that.
  const plain = (text: string, quotes: number) => text.replaceAll(new RegExp(`(?:[ \\t]*\\n(?:[ \\t]*>){0,${quotes}}[ \\t]*)+`, "g"), "\n").trimEnd();
  const lineOf = (node: Nodes) => markdown.slice(0, node.position!.start.offset).split("\n").length;
  const walk = (nodes: Nodes[], inText: boolean, quotes: number): Nodes[] => {
    const out: Nodes[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const node = nodes[i];
      const from = node.position;
      // The parser forgets where an address was if it found it after everything else.
      const here = unsupported.filter(({ line, source }) => (from ? line === lineOf(node) : source === textOf(node)));
      // Tags and lists that belong together are several nodes, one after the other.
      let left: string | undefined;
      let as: Choice = "not";
      let to = i;
      for (; to < nodes.length && here.length > 0; to++) {
        const source = from ? markdown.slice(from.start.offset, nodes[to].position?.end.offset) : textOf(nodes[to]);
        const found = here.find(one => [0, quotes].some(some => plain(one.source, 0) === plain(source, some)));
        left = found && withoutComments(found.source, nodes.slice(i, to + 1).some(node => hasEscapeInHtml(node, markdown)), codes);
        if (left !== undefined && (as = choose(left, inText)) !== "not") break;
        left = undefined;
      }
      if (left !== undefined) {
        at += signs(left).length;
        // What is defined in it is so for the rest of the document, too.
        out.push(...(inText ? [text(left)] : [as === "code" ? { type: "code" as const, value: left } : paragraph(left), ...nodes.slice(i, to + 1).flatMap(definitionsIn)]));
        i = to;
      } else if ("children" in node) out.push({ ...node, children: walk(shownIn(node), HOLD_TEXT.has(node.type), quotes + (node.type === "blockquote" ? 1 : 0)) } as Nodes);
      else {
        const says = node.type === "html" ? "" : textOf(node);
        at = isNext(says) ? at + signs(says).length : Infinity;
        out.push(node);
      }
    }
    return out;
  };
  const children = walk(root.children, false, 0) as RootContent[];
  return at === all.length ? { ...root, children } : undefined;
}

/** Also after an address that ends with a backslash. */
const hasEscapeInHtml = (node: Nodes, markdown: string): boolean =>
  node.type === "html" ? node.value.includes("\\<!--") || (node.value.startsWith("<!--") && markdown[(node.position?.start.offset ?? 0) - 1] === "\\") : "children" in node && node.children.some(child => hasEscapeInHtml(child, markdown));

const definitionsIn = (node: Nodes): Nodes[] => (node.type === "definition" ? [node] : "children" in node ? (node.children as Nodes[]).flatMap(definitionsIn) : []);

const textOf = (node: Nodes): string => ("value" in node ? node.value : "children" in node ? node.children.map(textOf).join("") : "");

const HOLD_TEXT = new Set(["paragraph", "heading", "strong", "emphasis", "delete", "link", "linkReference", "tableCell"]);
/** A block that is left keeps its lines. */
const paragraph = (source: string): Paragraph => ({ type: "paragraph", children: text(source).value.split("\n").flatMap((value, i): PhrasingContent[] => [...(i > 0 ? [{ type: "break" as const }] : []), { type: "text", value }]) });
/** Spaces show in it, as many as there are. */
const text = (source: string): Text => ({
  type: "text", value: source.replaceAll("\t", "    ").split("\n").map(line => line.trimEnd().replaceAll(/^ +| {2,}/g, spaces => "\u00a0".repeat(spaces.length))).join("\n"),
});

/** Whether every link leads where a link may lead. */
export const linksAreSafe = (nodes: AdfNode[]) => hrefsIn(nodes).every(href => /^[a-z\d]+:/i.test(href) && !/^(javascript|vbscript|data|blob|about|view-source):/i.test(href));

const hrefsIn = (nodes: AdfNode[]): string[] => nodes.flatMap(({ type, attrs, marks = [], content = [] }) => [
  ...(type === "media" ? [String(attrs?.url)] : []), ...marks.filter(mark => mark.type === "link").map(mark => String(mark.attrs?.href)), ...hrefsIn(content),
]);

const textIn = (nodes: AdfNode[], withImages = true): string =>
  nodes.map(({ type, text, attrs, content = [] }) => (type === "media" ? (withImages ? String(attrs?.alt ?? "") : "") : text ?? textIn(content, withImages))).join("");

/** Without signs, and what may stand for them in an address. */
const letters = (text: string | null | undefined) => (text ?? "").replace(/%[\da-f]{2}|[^\p{L}\p{N}]/giu, "");

/** The letters of all text. */
function lettersIn(node: Nodes): string {
  switch (node.type) {
    case "html":
      return letters(node.value.replace(/<!--[^]*?-->/g, "").replace(/<[^>]*>/g, ""));
    case "image":
    case "imageReference":
      return letters(node.alt);
    case "footnoteReference":
      return letters(node.label);
    case "footnoteDefinition":
      return letters(node.label) + inside(node.children);
    case "link":
      return inside(node.children);
    default:
      return "value" in node ? letters(node.value) : inside(shownIn(node));
  }
}

const inside = (nodes: Nodes[]) => nodes.map(lettersIn).join("");

/** What GFM shows of the children: cells that the header of the table does not have are left out. */
const shownIn = (node: Nodes): Nodes[] => (node.type === "table" ? node.children.map(row => ({ ...row, children: row.children.slice(0, node.children[0].children.length) })) : "children" in node ? node.children : []);

/** Whether there is more than tags, which show nothing or are reported. */
const hasText = (node: Nodes): boolean => ("children" in node ? node.children.some(hasText) : node.type !== "html" && textOf(node).trim() !== "");

/** Where links lead and images are. A link with a picture in it can only lead to one place. */
function addressesIn(node: Nodes, inLink: boolean): string[] {
  if (node.type === "image") return inLink ? [] : [node.url];
  const inner = shownIn(node).flatMap(child => addressesIn(child, inLink || node.type === "link"));
  // A link on nothing shows nothing. The parser adds the scheme to a bare address.
  return node.type === "link" && hasText(node) ? [...inner, node.url.replace(/^(http:\/\/|mailto:)/, "")] : inner;
}

/** Whether it matters what a line end in a text becomes. */
export const hasLineEnd = (node: Nodes): boolean => (node.type === "text" ? node.value.includes("\n") : "children" in node && node.children.some(hasLineEnd));

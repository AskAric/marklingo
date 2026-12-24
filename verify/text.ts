// What there was to read is still there, in its order, and every part that is reported stands
// there as the Markdown it is, not changed in a single sign.
import type { Nodes, PhrasingContent, Root, RootContent, Text } from "mdast";
import type { AdfNode, Difference } from "../src/index.ts";

/** Whether `source` stands there. Spaces do not count, and neither do comments, which nobody was to see. */
export function shows(source: string, nodes: AdfNode[]): boolean {
  const signs = (text: string) => text.replaceAll(/[\s\u200b]/g, "");
  return [true, false].some(isHtml => signs(textIn(nodes)).includes(signs(withoutComments(source, isHtml))));
}

/** Nobody was to see them. In HTML, a backslash in front of one means nothing. */
const withoutComments = (text: string, isHtml: boolean) => text.replaceAll(isHtml ? /<!--(?:-?>|[^]*?--!?>)/g : /(?<=(?<!\\)(?:\\\\)*)<!--(?:-?>|[^]*?--!?>)/g, "");

export function keepsText(meant: Nodes, shown: AdfNode[]): boolean {
  const text = textIn(shown);
  let at = 0;
  for (const letter of lettersIn(meant)) {
    at = text.indexOf(letter, at) + 1;
    if (at === 0) return false;
  }
  const all = letters([text, ...hrefsIn(shown)].join(" "));
  return addressesIn(meant, false).every(address => all.includes(letters(address)));
}

/**
 * What should show if everything is as it was meant, apart from the parts that are reported: the
 * same tree with those parts as plain text. Two parts of a line can be equal, and only one of them
 * wrong, so there is a tree for each choice.
 */
export function* leaving(root: Root, markdown: string, unsupported: Difference[]): Generator<Root> {
  let parts = 1;
  for (let choice = 0; choice < 2 ** Math.min(parts, 6); choice++) {
    const left = leavingSome(root, markdown, unsupported, at => (choice >> at) % 2 === 0);
    // Another choice may have more of them.
    parts = Math.max(parts, left.parts);
    yield left.root;
  }
}

function leavingSome(root: Root, markdown: string, unsupported: Difference[], chosen: (part: number) => boolean): { root: Root; parts: number } {
  let parts = 0;
  // Lines after the first may still have the markers of the quotes around them.
  const signs = (text: string) => text.replaceAll(/\s*\n[\s>]*/g, "\n").trimEnd();
  const lineOf = (node: Nodes) => markdown.slice(0, node.position!.start.offset).split("\n").length;
  const walk = (nodes: Nodes[], inText: boolean): Nodes[] => {
    const out: Nodes[] = [];
    for (let i = 0; i < nodes.length; i++) {
      const from = nodes[i].position;
      // The parser forgets where an address was if it found it after everything else.
      const here = unsupported.filter(({ line, source }) => (from ? line === lineOf(nodes[i]) : source === textOf(nodes[i])));
      // Tags and lists that belong together are several nodes, one after the other.
      let to = i;
      let found: Difference | undefined;
      for (; to < nodes.length && here.length > 0; to++) {
        const source = signs(from ? markdown.slice(from.start.offset, nodes[to].position?.end.offset) : textOf(nodes[to]));
        found = here.find(one => signs(one.source) === source);
        if (found && chosen(parts++)) break;
        found = undefined;
      }
      const node = nodes[i];
      if (found) {
        const left = text(withoutComments(found.source, nodes.slice(i, to + 1).some(hasEscapeInHtml)));
        // A block that is left keeps its lines.
        const lines = left.value.split("\n").flatMap((value, i): PhrasingContent[] => [...(i > 0 ? [{ type: "break" as const }] : []), { type: "text", value }]);
        out.push(...(inText ? [left] : [{ type: "paragraph" as const, children: lines }]));
        i = to;
      } else out.push("children" in node ? ({ ...node, children: walk(node.children, HOLD_TEXT.has(node.type)) } as Nodes) : node);
    }
    return out;
  };
  return { root: { ...root, children: walk(root.children, false) as RootContent[] }, parts };
}

const hasEscapeInHtml = (node: Nodes): boolean => (node.type === "html" ? node.value.includes("\\<!--") : "children" in node && node.children.some(hasEscapeInHtml));

const textOf = (node: Nodes): string => ("value" in node ? node.value : "children" in node ? node.children.map(textOf).join("") : "");

const HOLD_TEXT = new Set(["paragraph", "heading", "strong", "emphasis", "delete", "link", "linkReference", "tableCell"]);
/** Spaces show in it, as many as there are. */
const text = (source: string): Text => ({
  type: "text", value: source.replaceAll("\t", "    ").split("\n").map(line => line.trimEnd().replaceAll(/^ +| {2,}/g, spaces => "\u00a0".repeat(spaces.length))).join("\n"),
});

/** Whether every link leads where a link may lead. */
export const linksAreSafe = (nodes: AdfNode[]) => hrefsIn(nodes).every(href => /^[a-z\d]+:/i.test(href) && !/^(javascript|vbscript|data|blob|about|view-source):/i.test(href));

const hrefsIn = (nodes: AdfNode[]): string[] => nodes.flatMap(({ type, attrs, marks = [], content = [] }) => [
  ...(type === "media" ? [String(attrs?.url)] : []), ...marks.filter(mark => mark.type === "link").map(mark => String(mark.attrs?.href)), ...hrefsIn(content),
]);

const textIn = (nodes: AdfNode[]): string => nodes.map(({ type, text, attrs, content = [] }) => (type === "media" ? String(attrs?.alt ?? "") : text ?? textIn(content))).join("");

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

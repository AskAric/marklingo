// Everything else trusts `parseMarkdown`: every comparison starts from its tree. Here that tree is compared with the one
// of cmark-gfm, the parser of GitHub. Both have to be equal, except for what verify/gaps.ts lists.
import type { Definition, FootnoteDefinition, Nodes, Root } from "mdast";
import { parseMarkdown, plainLines } from "../src/gfm/parse.ts";
import type { Check } from "./check.ts";
import { cmark } from "./cmark.ts";
import type { CmarkNode } from "./cmark.ts";
import { specification } from "./corpus.ts";
import { A_LOT, addresses as addressesOf, codes, DOCUMENTS, documents, EMPHASIS, gaps, linked, lines, longTexts, MARKDOWN, mixedMarkdown, NARROW, neighbours, RARE, shortLines, sources, tasks, texts, WIDE } from "./domains.ts";
import { GAPS } from "./gaps.ts";

/** "known" is different, but only as `why` says. */
export type Verdict = "same" | "known" | "different";

export function reference(markdown: string, read: (markdown: string) => Root): { verdict: Verdict; why?: string; ours?: string; theirs?: string } {
  const [ours, theirs] = [plainTree(read(markdown)), cmark(markdown).flatMap(one => plainNode(one, true))].map(one => JSON.stringify(joined(one)));
  if (ours === theirs) return { verdict: "same" };
  const known = GAPS.filter(({ signs }) => signs.test(plainLines(markdown)));
  return known.length > 0 ? { verdict: "known", why: known.map(({ what }) => what).join("; "), ours, theirs } : { verdict: "different", ours, theirs };
}

const up = (to: number, from = 1) => Array.from({ length: to - from + 1 }, (_, i) => i + from);
const check = (name: string, domain: Check["domain"], full = false): Check => ({
  name: `GitHub, ${name}`,
  full,
  domain,
  wrong(input, note) {
    const { verdict, why, ours, theirs } = reference(input, parseMarkdown);
    if (verdict === "known") for (const rule of why!.split("; ")) note(`not as on GitHub: ${rule}`, JSON.stringify(input));
    return verdict === "different" ? `is read as ${ours}, and by the GitHub as ${theirs}` : undefined;
  },
});

/** What `parseMarkdown` reads is what GitHub reads. */
export const READING: Check[] = [
  {
    name: "GitHub, the known differences",
    domain: () => ({ size: GAPS.length, at: index => GAPS[index].example }),
    // One that is gone has to leave the list, or it would hide another one.
    wrong: input => (reference(input, parseMarkdown).verdict === "known" ? undefined : "is no difference any more"),
  },
  check("examples", () => ({ size: DOCUMENTS.length, at: index => DOCUMENTS[index] })),
  check("the examples of the specification", specification),
  check("rare inputs", () => ({ size: RARE.length, at: index => RARE[index] })),
  ...up(4).map(n => check(`${n} of ${MARKDOWN.length} pieces of Markdown`, () => sources(MARKDOWN, n), n > 3)),
  ...up(3).map(n => check(`text of ${n} of ${WIDE.length} characters, everywhere`, () => texts(WIDE, n), n > 2)),
  ...up(4, 3).map(n => check(`text of ${n} of ${NARROW.length} characters, everywhere`, () => texts(NARROW, n), n > 3)),
  ...up(4).map(n => check(`code blocks of ${n} symbols, everywhere`, () => codes(n), n > 3)),
  ...up(4).map(n => check(`lines of ${n} words and formats, everywhere`, () => lines(n), n > 3)),
  ...up(5).map(n => check(`documents of ${n} blocks`, () => documents(n), n > 4)),
  ...up(3).map(n => check(`documents of ${n} short lines`, () => shortLines(n), n > 2)),
  ...up(3).map(n => check(`addresses with ${n} signs`, () => addressesOf(n), n > 2)),
  ...up(6, 3).map(n => check(`${n} of ${EMPHASIS.length} signs in or next to emphasis`, () => sources(EMPHASIS, n), n > 5)),
  ...up(5).map(n => check(`${n} of ${EMPHASIS.length} signs in the text of a link or image`, () => linked(n), n > 4)),
  check("everything that makes a task", tasks),
  check("long texts", () => longTexts(100_000)),
  check("many long texts", () => longTexts(2_000_000), true),
  check("Markdown by chance", () => mixedMarkdown(100_000)),
  check("a lot of Markdown by chance", A_LOT, true),
  check("two blocks next to each other, indented in every way", neighbours),
  check("what Jira lacks, two of it next to each other, everywhere", gaps),
];

// The plain form of both trees.
type Plain = string | [name: string, says: string[], inside: Plain[]];

const node = (name: string, says: string[] = [], inside: Plain[] = []): Plain => [name, says, joined(inside)];

/** Spaces at its start show nowhere. cmark-gfm keeps some, and ours keeps others. */
function paragraph(inside: Plain[]): Plain {
  const [text, ...others] = joined(inside);
  return node("paragraph", [], typeof text === "string" ? [text.replace(/^[ \t]+/, ""), ...others] : inside);
}

/** Browsers leave out the spaces around an address. */
const to = (name: string, [url, ...others]: string[], inside: Plain[] = []) => node(name, [url.trim(), ...others], inside);

/** Text next to text is one. */
function joined(nodes: Plain[]): Plain[] {
  const out: Plain[] = [];
  for (const one of nodes) {
    const last = out.at(-1);
    if (typeof one === "string" && typeof last === "string") out[out.length - 1] = last + one;
    // Nobody sees the spaces after a line break.
    else if (typeof one === "string" && last?.[0] === "break") out.push(one.replace(/^[ \t]+/, ""));
    else out.push(one);
  }
  return out.filter(one => one !== "");
}

/** Empty lines at the end of code and HTML do not show. If nothing closes the block, both parsers leave out some, and not the same ones. */
const withoutEmptyEnd = (text: string) => text.replace(/\n+$/, "");

/** GitHub takes the first word of an info string for the language. */
const code = (info: string, text: string) => node("code", [/^[^ \t]*/.exec(info)![0], info.replace(/^[^ \t]*[ \t]*/, "").replace(/[ \t]+$/, ""), withoutEmptyEnd(text)]);

const NAMES: Record<string, string> = {
  block_quote: "blockquote", item: "listItem", emph: "emphasis", strikethrough: "delete", linebreak: "break", thematic_break: "thematicBreak", html_block: "html", html_inline: "html",
  code: "inlineCode", table_header: "row", table_row: "row", table_cell: "cell",
};

/** The plain form of what GitHub reads. */
function plainNode(one: CmarkNode, isAtTop = false): Plain[] {
  if (typeof one === "string") return [one];
  const [type, says, children] = one;
  const inside = children.flatMap(child => plainNode(child));
  switch (type) {
    case "softbreak":
      return ["\n"];
    case "code_block":
      return [code(says[0], says[1])];
    case "html_block":
      return [node("html", [withoutEmptyEnd(says[0])])];
    case "image":
      // A line end that is spelled by its number stays one there, and looks like a space.
      return [to("image", [...says, children.map(textOf).join("").replaceAll("\n", " ")])];
    case "link":
      return [to("link", says, inside)];
    case "paragraph":
      return [paragraph(inside)];
    case "tasklist":
      return [node("listItem", says, inside)];
    case "<unknown>":
      // cmark-gfm has no name for the types of footnotes. Those that are used come last, in the order in which they are used.
      return [isAtTop ? node("footnoteDefinition", [], inside) : node("footnoteReference", says)];
    default:
      return [node(NAMES[type] ?? type, says, inside)];
  }
}

/** The description of an image: S_render_node() in html.c. */
export const textOf = (one: CmarkNode): string => (typeof one === "string" ? one : one[0].endsWith("break") ? " " : one[0] === "code" || one[0] === "html_inline" ? one[1][0] : one[2].map(textOf).join(""));

/** The plain form of what our parser reads. `spread` is not in it, which nothing here reads. */
function plainTree(root: Root): Plain[] {
  const definitions = new Map<string, Definition>();
  const footnotes = new Map<string, FootnoteDefinition>();
  const calls: string[] = [];
  const collect = (one: Nodes) => {
    if (one.type === "definition" && !definitions.has(one.identifier)) definitions.set(one.identifier, one);
    if (one.type === "footnoteDefinition" && !footnotes.has(one.identifier)) footnotes.set(one.identifier, one);
    if (one.type === "footnoteReference" && !calls.includes(one.identifier)) calls.push(one.identifier);
    // GitHub ignores the cells that the header does not have, and the footnotes in them.
    if (one.type === "table") for (const { children } of one.children) children.slice(0, one.children[0].children.length).forEach(collect);
    else if ("children" in one) one.children.forEach(collect);
  };
  collect(root);
  const inside = (nodes: Nodes[]) => nodes.flatMap(plain);
  const plain = (one: Nodes): Plain[] => {
    switch (one.type) {
      case "text":
        return [one.value];
      case "break":
      case "thematicBreak":
        return [node(one.type)];
      case "html":
        return [node("html", [withoutEmptyEnd(one.value)])];
      case "inlineCode":
        return [node("inlineCode", [one.value.replaceAll("\n", " ")])];
      case "code":
        return [code(one.meta ? `${one.lang} ${one.meta}` : (one.lang ?? ""), one.value)];
      case "heading":
        return [node("heading", [String(one.depth)], inside(one.children))];
      case "list":
        return [node("list", [one.ordered ? String(one.start) : "-"], inside(one.children))];
      case "listItem":
        return [node("listItem", one.checked == null ? [] : [one.checked ? "x" : " "], inside(one.children))];
      case "table": {
        // GFM 4.10: cells that are missing are empty, and those that are too many are ignored.
        const cell = (inside: Plain[]) => node("cell", [], inside.length === 1 && inside[0] === " " ? [] : inside);
        const rows = one.children.map(row => one.children[0].children.map((_, i) => cell(inside(row.children[i]?.children ?? []))));
        return [node("table", one.align!.map(align => align ?? ""), rows.map(row => node("row", [], row)))];
      }
      case "link":
        return [to("link", [one.url, one.title ?? ""], inside(one.children))];
      case "image":
        // The end of a line is a space there: S_render_node() in html.c.
        return [to("image", [one.url, one.title ?? "", (one.alt ?? "").replaceAll("\n", " ")])];
      case "linkReference":
      case "imageReference": {
        const { url, title } = definitions.get(one.identifier)!;
        return plain(one.type === "linkReference" ? { type: "link", url, title, children: one.children } : { type: "image", url, title, alt: one.alt });
      }
      case "footnoteReference":
        return [node("footnoteReference", [String(calls.indexOf(one.identifier) + 1)])];
      case "definition":
      case "footnoteDefinition":
        return []; // Shown where they are used, and below.
      case "paragraph":
        return [paragraph(inside(one.children))];
      case "blockquote":
      case "strong":
      case "emphasis":
      case "delete":
        return [node(one.type, [], inside(one.children))];
      default:
        throw new Error(`Markdown has no ${one.type}`);
    }
  };
  return [...inside(root.children), ...calls.map(name => node("footnoteDefinition", [], inside(footnotes.get(name)!.children)))];
}

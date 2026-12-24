// Reads wiki markup the way Jira does. Atlassian's own parser agreed with a live
// Jira Cloud site on 142 of the 143 spellings tried there. The other one only has an empty line more.
import { createRequire } from "node:module";
import type { Nodes } from "mdast";
import { parseMarkdown } from "../src/gfm/parse.ts";
import { resolve } from "../src/gfm/resolve.ts";

type AdfNode = { type: string; text?: string; attrs?: Record<string, unknown>; marks?: { type: string; attrs?: Record<string, unknown> }[]; content?: AdfNode[] };

const { WikiMarkupTransformer } = createRequire(import.meta.url)("@atlaskit/editor-wikimarkup-transformer");
const transformer = new WikiMarkupTransformer();
const quiet = <T>(run: () => T): T => {
  const { log, warn, error } = console;
  console.log = console.warn = console.error = () => {};
  try {
    return run();
  } finally {
    Object.assign(console, { log, warn, error });
  }
};
export const readWiki = (wiki: string): AdfNode => quiet(() => transformer.parse(wiki).toJSON());

/**
 * Throws unless Atlassian's editor schema accepts the document. The editor alone
 * refuses links on code, which the ADF format itself allows, so those are left out.
 */
export function checkAdf(adf: object) {
  const withoutCodeLinks = JSON.parse(JSON.stringify(adf), (key, value) =>
    key === "marks" && value.some((mark: { type: string }) => mark.type === "code") ? value.filter((mark: { type: string }) => mark.type !== "link") : value);
  transformer.schema.nodeFromJSON(withoutCodeLinks).check();
}

/** Of all that is reported, what Jira cannot show. */
export const unsupportedIn = <One extends { kind: string }>({ warnings }: { warnings: One[] }): One[] => warnings.filter(({ kind }) => kind === "unsupported");

/** Every visible character with the blocks and formatting around it; spaces are left out. */
export type Seen = { char: string; where: string }[];

const BLOCKS: Record<string, string> = { bulletList: "ul", orderedList: "ol", blockquote: "quote", codeBlock: "pre", tableHeader: "cell", tableCell: "cell" };
const MARKS: Record<string, string> = { strong: "strong", em: "em", strike: "strike", code: "code", underline: "underline" };

export const seenInJira = (wiki: string): Seen => seenInAdf(readWiki(wiki));

export function seenInAdf(document: AdfNode): Seen {
  const seen: Seen = [];
  const walk = (node: AdfNode, path: string[], header: boolean) => {
    if (node.type === "emoji") return void seen.push({ char: `<${node.attrs?.shortName}>`, where: "emoji" });
    if (node.type === "rule") return add(seen, "―", path, []);
    if (node.type === "media" && node.attrs?.type === "external") return void seen.push({ char: `<image ${String(node.attrs.url).replaceAll("!", "%21")}>`, where: `${path.join(">")}|` });
    if (node.type === "text") {
      const marks = (node.marks ?? []).filter(m => !(header && m.type === "strong"));
      return add(seen, node.text!, path, marks.filter(m => m.type !== "textColor" || m.attrs?.color !== "#172b4d").map(m => (m.type === "link" ? link(String(m.attrs?.href)) : MARKS[m.type] ?? String(m.attrs?.type ?? m.type))));
    }
    if (!node.content && !["paragraph", "doc", "hardBreak", "heading", "tableCell", "tableHeader", "codeBlock", "listItem", "blockquote", "mediaSingle"].includes(node.type)) {
      seen.push({ char: `<${node.type}>`, where: "unexpected" });
    }
    const name = node.type === "heading" ? `h${node.attrs?.level}` : BLOCKS[node.type];
    for (const child of node.content ?? []) walk(child, name ? [...path, name] : path, header || node.type === "tableHeader");
  };
  walk(document, [], false);
  return seen;
}

/** `asJira` is for wiki markup: it also links bare addresses that only Jira would, such as http://localhost:4000, and code in a link is only text. */
export function seenInMarkdown(markdown: string, { asJira = true } = {}): Seen {
  const seen: Seen = [];
  const names: Record<string, string> = { blockquote: "quote", tableCell: "cell" };
  const root = resolve(parseMarkdown(markdown));
  const addresses = new Map(root.children.flatMap(n => (n.type === "definition" ? [[n.identifier, n.url] as const] : [])));
  const walk = (node: Nodes, path: string[], marks: string[]) => {
    if (node.type === "text") {
      if (!asJira) return add(seen, node.value, path, marks);
      for (const part of node.value.split(BARE)) add(seen, part, path, marks.length === 0 && part.split(BARE).length > 1 ? [link(part)] : marks);
      return;
    }
    if (node.type === "inlineCode") {
      const links = marks.filter(mark => mark.startsWith("link:"));
      return add(seen, node.value, path, asJira && links.length > 0 ? marks : [...links, "code"]);
    }
    if (node.type === "html" && node.value.startsWith("<!--")) return;
    if (node.type === "html" && !/^\s*<br/i.test(node.value)) return add(seen, node.value, path, marks);
    if (node.type === "code") return add(seen, node.value, [...path, "pre"], []);
    if (node.type === "thematicBreak") return add(seen, "―", path, []);
    if (node.type === "image") return void seen.push({ char: `<image ${node.url.replaceAll("!", "%21")}>`, where: `${path.join(">")}|` });
    if (node.type === "underline") marks = [...marks, "underline"];
    if (node.type === "subscript" || node.type === "superscript") marks = [...marks, node.type.slice(0, 3)];
    if (node.type === "strong") marks = [...marks, "strong"];
    if (node.type === "emphasis") marks = [...marks, "em"];
    if (node.type === "delete") marks = [...marks, "strike"];
    if (node.type === "link") marks = [...marks, link(address(node.url))];
    if (node.type === "linkReference") marks = [...marks, link(address(addresses.get(node.identifier)!))];
    if (node.type === "list") path = [...path, node.ordered ? "ol" : "ul"];
    else if (node.type === "heading") path = [...path, `h${node.depth}`];
    else if (names[node.type]) path = [...path, names[node.type]];
    if (node.type === "listItem" && node.checked != null) add(seen, node.checked ? "☑" : "☐", path, []);
    // GFM leaves out the cells that the header does not have.
    if (node.type === "table") for (const row of node.children) row.children.slice(0, node.children[0].children.length).forEach(cell => walk(cell, path, marks));
    else if ("children" in node) node.children.forEach(child => walk(child, path, marks));
  };
  walk(root, [], []);
  return seen;
}

const BARE = /((?<!\S)https?:\/\/[\w\-./:?=&%#~+,@]*[\w/](?!\S))/i;
/** CommonMark writes a backslash as %5C. Left as it is, a browser would read a slash. */
const address = (url: string) => url.replaceAll("\\", "%5C");

/** The address a browser opens. */
const link = (url: string) => {
  url = url.replace(/%(?![0-9a-f]{2})/gi, "%25");
  const href = URL.canParse(url) ? new URL(url).href : url;
  try {
    return `link:${decodeURIComponent(href)}`;
  } catch {
    return `link:${href}`;
  }
};

function add(seen: Seen, text: string, path: string[], marks: string[]) {
  const where = [...path, ...new Set(marks)].length ? `${path.join(">")}|${[...new Set(marks)].sort().join("\n")}` : "|";
  for (const char of text) if (!/[\s\u200b]/.test(char)) seen.push({ char, where });
}

/** Wiki markup may leave symbols out of bold, italics, strikethrough and underline, \ and | out of code, and [ ] and | out of links. */
export const withoutLooksOfSymbols = (seen: Seen): Seen => seen.map(({ char, where }) => {
  const [path, marks] = [where.slice(0, where.indexOf("|")), where.slice(where.indexOf("|") + 1)];
  const others = marks.split("\n").filter(mark => !["strong", "em", "strike", "underline"].includes(mark) && !(mark === "code" && "\\|".includes(char)) && !(mark.startsWith("link:") && "[]|".includes(char)));
  return { char, where: "*_-+^~{}[]|\\!?#()".includes(char) ? `${path}|${others.join("\n")}` : where };
});

export const textOf = (seen: Seen) => seen.map(s => s.char).join("");


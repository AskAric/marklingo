// Checks the way back, from Jira to Markdown:
//   - Without a warning, there is nothing to see in Markdown that differs from what Jira shows.
//   - With warnings, Markdown shows exactly what is left without the things they name, and each of
//     them names something that is there. Where a list or another block is in a table cell, only the
//     text and its order is checked. How that is spelled is in test/back.test.ts.
//   - Markdown that Jira can show without any difference comes back as Markdown that means the same.
//
// `leftOf` says what should be left. Whether Markdown shows it is what `identical` of the second opinion
// says, for every look, link and line. It lets through what nobody can see: ordinary spaces that run
// together or stand at an edge, how spaces look, and blocks that show nothing.
import type { Nodes, Root } from "mdast";
import type { AdfMark, AdfNode } from "../src/adf/adf.ts";
import { parseMarkdown } from "../src/gfm/parse.ts";
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToMarkdown } from "../src/index.ts";
import { warningOf } from "../src/gfm/warnings.ts";
import type { Warning } from "../src/index.ts";
import { readWiki } from "../src/wiki/read.ts";
import type { Check, Note } from "./check.ts";
import { cmark } from "./cmark.ts";
import type { CmarkNode } from "./cmark.ts";
import { orFalse } from "./comparison.ts";
import { DOCUMENTS, documents, lines, MARKDOWN, NARROW, sources, texts } from "./domains.ts";
import type { Domain } from "./domains.ts";
import { identical, notesOfAdf, notesOfMarkdown } from "./second.ts";

type Notes = ReturnType<typeof notesOfAdf>;
type Attributes = Record<string, any>;

const n = (type: string, attrs: Attributes = {}, ...content: AdfNode[]): AdfNode => ({ type, attrs, content });
const p = (...content: AdfNode[]) => n("paragraph", {}, ...content);
const t = (text: string, ...marks: (string | AdfMark)[]): AdfNode => ({ type: "text", text, marks: marks.map(mark => (typeof mark === "string" ? { type: mark } : mark)) });
const link = (href = "https://e.com/"): AdfMark => ({ type: "link", attrs: { href } });
const raised: AdfMark = { type: "subsup", attrs: { type: "sup" } };

/* What should be left. */

const isSafe = (url: unknown) => /^(https?:\/\/[\w[]|ftp:\/\/\w|mailto:\w|tel:\d)/i.test(String(url));
/** What a node that stands for a text says. */
const SAYS: Record<string, (attrs: Attributes) => string> = {
  mention: ({ id, text }) => text || `@${id.replace("accountid:", "")}`, date: ({ timestamp }) => new Date(Number(timestamp)).toISOString().slice(0, 10),
  status: ({ text }) => text, placeholder: ({ text }) => text, inlineExtension: ({ text }) => text, unknownInline: ({ text }) => text,
};
const ICONS: Record<string, string> = { ":check_mark:": "✅", ":cross_mark:": "❌", ":smile:": "🙂", ":red_star:": "⭐" };
const UNSEEN = /^(__.*|localId|uniqueId|occurrenceKey|collection|id|type|widthType|text|level|language|order|state|url|alt|href)$/;
const FILLED_IN = ["colspan=1", "rowspan=1", "layout=default", "layout=center", "width=200", "height=183"];

/** Stand for a sign that starts an item, until it is clear whether GFM has a checkbox for it. */
const BOXES: Record<string, string> = { "☑": "\ue001", "☐": "\ue002" };
/** The same for the tasks of ADF, which have a box to tick. */
const TASKS: Record<string, string> = { "☑": "\ue003", "☐": "\ue004" };

/** These say of what they are. For the others, `source` is only more of the text around it. */
const SAY_WHICH = new Set(["attachment", "link", "address", "emoji", "iconColor"].map(name => warningOf(name, "").reason));
const keyOf = ({ reason, source }: Warning) => (SAY_WHICH.has(reason) ? `${reason}: ${source}` : reason);
const lossOf = (name: string, source = "") => keyOf(warningOf(name, source));

/** `isSure` is false if there is more to it than is said here. */
function leftOf(document: AdfNode[]): { nodes: AdfNode[]; lost: Set<string>; isSure: boolean } {
  const lost = new Set<string>();
  let isSure = true;
  const lose = (name: string, source?: string) => !lost.add(lossOf(name, source));
  let inTable = false;
  const attributes = ({ type, attrs = {} }: AdfNode | AdfMark) => {
    for (const [name, value] of Object.entries(attrs)) if (value && !UNSEEN.test(name) && !FILLED_IN.includes(`${name}=${value}`)) lose(`${type} ${name}`);
  };
  const marksOf = ({ marks = [], text = "" }: AdfNode) => marks.filter(mark => {
    if (mark.type === "link" && !isSafe(mark.attrs?.href)) return lose("link", String(mark.attrs?.href || text));
    if (["strong", "em", "strike", "code", "link"].includes(mark.type)) return attributes(mark), true;
    if (JSON.stringify(mark).toLowerCase().includes('"#172b4d"')) return false; // The color all text has.
    return ["underline", "subsup"].includes(mark.type) || lose(mark.type);
  }).map(mark => (mark.type === "link" ? link(String(mark.attrs!.href)) : mark.type === "subsup" ? mark : { type: mark.type }));
  const all = (nodes: AdfNode[] = []) => nodes.flatMap(one);
  const list = (items: AdfNode[]) => n("bulletList", {}, ...items);
  const item = (content: AdfNode[]) => {
    const [start] = (content[0]?.type === "paragraph" && content[0].content) || [];
    if (start?.text && !start.marks?.length) start.text = start.text.replace(/^[☑☐](?= )/, sign => BOXES[sign]);
    return n("listItem", {}, ...content);
  };

  function one(node: AdfNode): AdfNode[] {
    const { type, content = [] } = node;
    const attrs: Attributes = node.attrs ?? {};
    const says = SAYS[type];
    if (says) return lose(type), [t(says(attrs), ...marksOf(node)), ...all(content)];
    switch (type) {
      case "text":
        // A line ending that is not a node of its own is a space.
        return [t(node.text!.replaceAll(/[\r\n]/g, " "), ...marksOf(node))];
      case "hardBreak":
        return [node];
      case "emoji": {
        const icon = ICONS[attrs.shortName] ?? (attrs.text?.startsWith(":") ? undefined : attrs.text);
        if (!icon || attrs.shortName === ":red_star:") lose(attrs.shortName === ":red_star:" ? "iconColor" : "emoji", attrs.shortName);
        return [t(icon ?? attrs.shortName, ...marksOf(node))];
      }
      case "inlineCard": {
        lose(type);
        const url = attrs.url ?? attrs.data.url;
        return [t(attrs.data?.name ?? url, ...marksOf({ type, marks: [link(url)] }))];
      }
      case "blockCard":
      case "embedCard":
        lose(type);
        return [p(t(attrs.url, link(attrs.url)))];
      case "media":
      case "mediaInline":
        if (isSafe(attrs.url)) {
          attributes(node);
          const [on] = marksOf(node).filter(({ type }) => type === "link");
          return [n("mediaSingle", {}, n("media", { type: "external", url: attrs.url, alt: on ? linked(attrs.alt, on.attrs!.href) : attrs.alt }))];
        }
        lose("attachment", attrs.alt || attrs.id || type);
        return [t(`[${attrs.alt || attrs.id || type}] `)];
      case "mediaSingle":
      case "mediaGroup": {
        const media = all(content);
        if (media[0]?.type === "text") return [p(...media)];
        return attributes(node), media;
      }
      case "panel":
        lose(type);
        return [n("blockquote", {}, ...all(content))];
      case "taskList":
        return [list(content.map(task => {
          if (task.content!.every(({ type, text }) => type === "hardBreak" || text?.match(/^[ \t\r\n\u200b]*$/))) lose("emptyTask");
          return item([p(t(`${TASKS[task.attrs!.state === "DONE" ? "☑" : "☐"]} `), ...all(task.content))]);
        }))];
      case "decisionList":
        lose(type);
        return [list(content.map(decision => item([p(...all(decision.content))])))];
      case "table":
        if (inTable) isSure = false;
        return inTable ? [n("table")] : [table(node)];
      case "paragraph":
      case "heading":
      case "codeBlock":
      case "rule":
      case "blockquote":
      case "bulletList":
      case "orderedList": {
        for (const mark of node.marks ?? []) lose(mark.type);
        attributes(node);
        const inner = type === "codeBlock" ? content : all(content);
        // Only ordinary and zero-width spaces show nothing.
        const isEmpty = type === "paragraph" && content.every(({ type, text }) => type === "hardBreak" || /^[ \t\r\n\u200b]*$/.test(text ?? "a"));
        return [n(type, { level: attrs.level, order: attrs.order, language: attrs.language }, ...(isEmpty ? [] : inner))];
      }
      case "listItem":
        return attributes(node), [item(all(content))];
      default:
        lose(type);
        return [p(t(attrs.title ?? attrs.text ?? "")), ...(content[0]?.type === "text" ? [p(...all(content))] : all(content))];
    }
  }

  /** Every row gets all of its cells, and there is a header in any case. */
  function table(node: AdfNode): AdfNode {
    attributes(node);
    const grid: AdfNode[][] = node.content!.map(() => []);
    for (const [y, row] of node.content!.entries()) for (const cell of row.content ?? []) {
      attributes(cell);
      const x = [...grid[y], undefined].findIndex(taken => !taken);
      const { colspan = 1, rowspan = 1 } = cell.attrs as Attributes;
      for (let i = 0; i < colspan * rowspan; i++) (grid[y + Math.floor(i / colspan)] ?? [])[x + (i % colspan)] = i === 0 ? cell : n("nothing");
    }
    const width = Math.max(...grid.map(row => row.length));
    const hasHeader = grid[0].some(cell => cell?.type === "tableHeader");
    if (!hasHeader) lose("noHeader");
    if (!hasHeader) grid.unshift([]);
    return n("table", {}, ...grid.map((row, y) => n("tableRow", {}, ...Array.from({ length: width }, (_, x) => {
      const { type, content } = row[x] ?? n("nothing");
      inTable = true;
      const blocks = all(content);
      inTable = false;
      if (blocks.some(block => block.type !== "paragraph" && block.type !== "mediaSingle")) isSure = false;
      const isBold = type === "tableHeader" && y > 0;
      const shows = JSON.stringify(blocks).match(/"text":"[^"]*[^" ]|"url"/);
      if (shows && isBold) lose("headerInBody");
      if (shows && type === "tableCell" && y === 0) lose("cellInHeader");
      return n(y === 0 ? "tableHeader" : "tableCell", {}, ...(isBold ? blocks.map(block => ({ ...block, content: block.content!.map(node => (node.text ? t(node.text, ...(node.marks ?? []), "strong") : node)) })) : blocks));
    }))));
  }
  return { nodes: all(document), lost, isSure };
}

/* Whether that is what Markdown shows. */

function wrongWith(shown: AdfNode[], markdown: string, warnings: Warning[]): string | undefined {
  const { nodes, lost, isSure } = leftOf(shown);
  const root = withLinkedImages(parseMarkdown(markdown));
  const warned = new Set(warnings.map(keyOf));
  if (isSure) {
    const meant = withBoxes(notesOfAdf(asLetters(nodes), true), lost);
    // GitHub reads a line ending as a line break in a comment, and as a space in a file.
    for (const newline of ["break", "space"] as const) {
      const isSame = orFalse(() => {
        const seen = notesOfMarkdown(asLetters(root), newline, false);
        for (const address of madeLinks(meant, seen)) lost.add(lossOf("address", address));
        return identical(meant, seen);
      });
      if (!isSame) return `shows something else, with a line ending as a ${newline}`;
    }
    if (labelsIn(nodes) !== labelsIn(root)) return "has another language or description";
    for (const one of warned) if (!lost.has(one)) return `has a needless warning ${one}`;
  } else if (!warnings.some(({ reason }) => reason.endsWith(" in a table"))) return "has no warning for a table";
  for (const one of lost) if (!warned.has(one)) return `has no warning ${one}`;
  return keeps(textIn(root), wordsIn(shown)) ? undefined : "lost some text";
}

/** The second opinion lets [ ] | \ be missing in links and code, and does not look at zero-width spaces. Here nothing may be missing, so they are letters. */
const asLetters = <T>(tree: T): T => JSON.parse(JSON.stringify(tree), (key, value) =>
  ["text", "value", "char"].includes(key) && typeof value === "string" ? value.replaceAll(/[[\]|\\]/g, sign => String.fromCharCode(0xe000 + sign.charCodeAt(0))).replaceAll("\u200b", "\ue100") : value);
const asSigns = (text: string) => text.replaceAll(/[\ue000-\ue07f]/g, letter => String.fromCharCode(letter.charCodeAt(0) - 0xe000));

/** The second opinion does not know a link on an image. Here it is a part of the description. */
const linked = (alt = "", href: unknown) => `${alt} on a link to ${href}`;
const withLinkedImages = (root: Root): Root => JSON.parse(JSON.stringify(root), (_, node) =>
  node?.type === "link" && node.children.length === 1 && node.children[0].type === "image" ? { ...node.children[0], alt: linked(node.children[0].alt, node.url) } : node);

/**
 * A box that starts an item is a real checkbox in GFM if there is text next to it, if only the marker of the item is
 * before it in its line, and if it is not open while `[x]` is in that line.
 */
const withBoxes = (notes: Notes, lost: Set<string>): Notes => notes.map((note, i) => {
  const sign = ["☑", "☐"].find(sign => [BOXES[sign], TASKS[sign]].includes(note.char));
  if (!sign) return note;
  const hasText = notes[i + 1]?.at === note.at && notes[i + 1].gap === " ";
  const length = notes.slice(i + 1).findIndex(({ at, gap }) => at !== note.at || /[^ ]/.test(gap));
  const line = notes.slice(i + 1, length < 0 ? undefined : i + 1 + length);
  // `[x]` is a link, too, if its text is only that.
  const text = line.map(({ char, to }, j) => (to && to !== line[j - 1]?.to ? "[" : "") + asSigns(char) + (to && to !== line[j + 1]?.to ? "]" : "")).join("");
  const isOwnLine = !note.at.includes("quote") && !(isItem(notes[i - 1]) && isItem(notes[i - 3]) && notes[i - 1].at.startsWith(notes[i - 3].at));
  const isReal = hasText && isOwnLine && (sign === "☑" || !/\[[xX]\]/.test(text));
  if (hasText && !isReal && note.char === TASKS[sign]) lost.add(lossOf("taskItem"));
  return { ...note, char: sign, more: isReal ? "a real checkbox" : "" };
});
const isItem = (note: Notes[number] | undefined) => note !== undefined && /item$/.test(note.at) && note.char === "";

/**
 * Many GFM renderers make a link of an address that is only text in Jira. It has to lead to itself, must not
 * run on into Chinese text or end too early, and has to be warned of. Takes these links off `shown`.
 */
function madeLinks(meant: Notes, shown: Notes): string[] {
  const letters = (text: string) => text.replaceAll(/%[\da-f]{2}|[^a-z\d]/gi, "").toLowerCase();
  const made: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    const { to, at, looks } = shown[i];
    if (!to || meant[i]?.to !== "") continue;
    const length = shown.slice(i).findIndex((note, j) => note.to !== to || note.at !== at || (j > 0 && note.gap !== "") || meant[i + j]?.to !== "");
    const run = shown.slice(i, length < 0 ? undefined : i + length);
    const address = asSigns(run.map(note => note.char).join(""));
    const next = shown[i + run.length];
    const goesOn = next?.at === at && !next.gap && !next.to && next.looks === looks && (address.includes("://") ? /[\w/#%=&]/ : /\w/).test(next.char);
    if (goesOn || !/^[!-~]+$/.test(address) || !letters(to).endsWith(letters(address))) continue;
    for (const note of run) [note.to, note.link] = ["", ""];
    made.push(address);
  }
  return made;
}

/** The languages of code and the descriptions of images, which the second opinion does not look at. */
const labelsIn = (tree: object): string => (JSON.stringify(tree).match(/"(lang|language|alt)":"([^"\\]|\\.)+"/g) ?? []).map(label => label.replace("language", "lang")).join();

/** All text of a document from Jira, whatever it is in. */
const wordsIn = (nodes: AdfNode[]): string => nodes.map(({ type, text = "", attrs = {}, content = [] }) =>
  text + (type === "emoji" || type === "hardBreak" ? "" : `${attrs.title ?? ""}${attrs.text ?? ""}`) + wordsIn(content)).join("");
const textIn = (node: Nodes): string => ("checked" in node && node.checked != null ? "☑☐" : "") + ("value" in node ? node.value : "alt" in node ? (node.alt ?? "") : "children" in node ? node.children.map(textIn).join("") : "");

/** GitHub has to see the same texts and looks as our parser: whether `**` next to a sign makes text bold is easy to get wrong. */
const TAGS: Record<string, string> = { strong: "strong", emphasis: "em", delete: "s" };
const GITHUB: Record<string, string> = { strong: "strong", emph: "em", strikethrough: "s" };
const looksIn = (nodes: CmarkNode[]): string => nodes.map(node => {
  if (typeof node === "string") return node;
  const [type, says, inside] = node;
  if (type === "tasklist") return `[${says[0]}]${looksIn(inside)}`;
  if (type in GITHUB) return `1${GITHUB[type]}${looksIn(inside)}-1${GITHUB[type]}`;
  return ["code", "html_inline", "html_block"].includes(type) ? says[0] : type === "code_block" ? says[1] : looksIn(inside);
}).join("").replaceAll(/\s/g, "");
const looksOf = (node: Nodes): string => {
  const inner = "children" in node ? node.children.map(looksOf).join("") : "value" in node ? node.value : "alt" in node ? (node.alt ?? "") : "";
  const box = "checked" in node && node.checked != null ? (node.checked ? "[x]" : "[ ]") : "";
  return (node.type in TAGS ? `1${TAGS[node.type]}${inner}-1${TAGS[node.type]}` : box + inner).replaceAll(/\s/g, "");
};

/** Whether every character of `words` is in `text`, in the same order. Which box is checked is not looked at here. */
function keeps(text: string, words: string): boolean {
  let at = 0;
  return [...words.replaceAll(/[\s\u200b]/g, "")].every(char => (at = text.indexOf(char, at) + 1) > 0);
}

/* The checks. */

const describe = (markdown: string, wrong: string | undefined) => wrong && `${JSON.stringify(markdown)} ${wrong}`;
/** The library looks at what it writes, too. That it finds something is a mistake in it, or in how it looks. */
const doubted = (warnings: Warning[]) => (warnings.some(({ reason }) => reason.startsWith("This library would")) ? "is only the text, as the library did not trust its own Markdown" : undefined);

function wrongFromWiki(wiki: string, note: Note): string | undefined {
  const { markdown, warnings } = wikiToMarkdown(wiki);
  for (const { reason } of warnings) note(`a warning "${reason}"`, JSON.stringify(wiki));
  if (doubted(warnings)) return describe(markdown, doubted(warnings));
  if (warnings.some(({ reason }) => reason.startsWith("Atlassian's parser"))) return describe(markdown, keeps(textIn(parseMarkdown(markdown)), wiki) ? undefined : "lost some text");
  return describe(markdown, wrongWith(readWiki(wiki), markdown, warnings));
}

function wrongFromAdf(json: string, note: Note): string | undefined {
  const content = JSON.parse(json) as AdfNode[];
  const { markdown, warnings } = adfToMarkdown({ type: "doc", version: 1, content });
  for (const { reason } of warnings) note(`a warning "${reason}"`, json);
  return describe(markdown, doubted(warnings) ?? wrongWith(content, markdown, warnings) ?? (looksOf(parseMarkdown(markdown)) === looksIn(cmark(markdown)) ? undefined : "looks different on GitHub"));
}

/** There and back again, if nothing at all is reported on the way there. */
function wrongAfterBoth(markdown: string, note: Note): string | undefined {
  const { wiki, ...v2 } = markdownToWiki(markdown);
  const { adf, ...v3 } = markdownToAdf(markdown);
  for (const { reported, back } of [{ reported: v2, back: () => wikiToMarkdown(wiki) }, { reported: v3, back: () => adfToMarkdown(adf) }]) {
    if (Object.values(reported).some(list => list.length > 0)) continue;
    const { markdown: again, warnings } = back();
    for (const { reason } of warnings) note(`comes back with a warning "${reason}"`, JSON.stringify(markdown));
    if (doubted(warnings)) return `came back as ${JSON.stringify(again)}, which ${doubted(warnings)}`;
    // Wiki markup needs a space that nobody sees for an empty line.
    const [meant, seen] = [markdown, markdown.includes("\u200b") ? again : again.replaceAll("\u200b", "")].map(source => () => asLetters(notesOfMarkdown(asLetters(parseMarkdown(source)), "break", false)));
    if (warnings.length === 0 && !orFalse(() => identical(meant(), seen()))) return `came back as ${JSON.stringify(again)}`;
  }
  return undefined;
}

/* What it is checked with. */

/** `length` parts next to each other, in every place. */
function inPlaces<T>(parts: T[], length: number, places: ((...parts: T[]) => string)[]): Domain<string> {
  return {
    size: parts.length ** length * places.length,
    at: index => places[index % places.length](...Array.from({ length }, (_, i) => parts[Math.floor(index / places.length / parts.length ** i) % parts.length])),
  };
}

/** Every sign wiki markup reads specially, whole pieces of it, and some of Markdown. */
const WIKI = [
  ..."*_-{}[]|\\~`# a中，", "\n", "{*}", "{{", "}}", "\n* ", "\n# ", "\n|", "||", "https://e.com/x", "{quote}", "{code}", "(/)", "!https://e.com/i!", // The first ones are the most important.
  ..."+^!?&<:.1", "\n\n", "{_}", "\\\\", "\n#* ", "\nh2. ", "\nbq. ", "----", "[t|https://e.com/]", "[^a.log]", "[~x]", "{noformat}", "{panel}", "{color:red}", "{color}", ":)", "\n|a|b|\n", "\n||a||b||\n", "\u00a0", "😀", "☑ ",
];
const FEW = WIKI.slice(0, 29);
const WIKI_PLACES: ((...text: string[]) => string)[] = ([
  s => `h2. ${s}`, s => `* a\n* ☑ ${s}`, s => `# ${s}\n## b`, s => `{quote}${s}{quote}`, s => `{panel:title=T}\n${s}\n{panel}`, s => `||${s}||b||\n|c|${s}|`, s => `中{*}${s}{*}文`, s => `a _${s}_ -${s}- b`, s => `{{${s}}}`,
  s => `[${s}|https://e.com/a]`, s => `[a|https://e.com/${s}]`, s => `{code}\n${s}\n{code}`,
] as ((text: string) => string)[]).map(place => (...text) => place(text.join("")));
const WIKI_BLOCKS = [
  "a", "a\nb", "h1. a\\\\b", "* a", "* a\n** b\n* c", "# a", "# a\n## b\n### c", "# a\n#* b", "* ☑ a", "bq. a", "{quote}\n* a\n\nb\n{quote}", "{code:sql}\na\n  b\n{code}", "{panel:title=T|bgColor=#fff}\n* a\n{panel}", "||a||b||\n|c|d|", "|a|b\\\\c|", "||a|b|\n||c|d|",
  "|a\n* b\n* c|d|", "|{code}\na\n\nb\n{code}|", "|!https://e.com/i!|a [^b.txt]|", "----", "!https://e.com/i|width=30!", "!a.png|thumbnail!", "[^a.log]", "a !https://e.com/i! b", "[a|https://e.com/|smart-link]", "[a|https://e.com/|smart-card]", "[a|https://e.com/|smart-embed]",
];
const WIKI_AROUND = ([s => s, s => `{quote}\n${s}\n{quote}`, s => `{panel}\n${s}\n{panel}`, s => `||h||\n|${s}|`, s => `* z\n${s}`] as ((text: string) => string)[]).flatMap(around => ["\n", "\n\n"].map(gap => (...blocks: string[]) => around(blocks.join(gap))));

const adf = (...nodes: AdfNode[]) => JSON.stringify(nodes);
const row = (...cells: AdfNode[]) => n("tableRow", {}, ...cells);
const td = (...content: AdfNode[]) => n("tableCell", {}, ...content);
const th = (...content: AdfNode[]) => n("tableHeader", {}, ...content);
const li = (...content: AdfNode[]) => n("listItem", {}, ...content);
const media = (attrs: Attributes) => n("mediaSingle", { layout: "center" }, n("media", attrs));

/** Every sign Markdown reads specially, and one of each kind that it does not. */
const SIGNS = [..."*_~`|\\[]()<>#-+=.!&;:/@'\"%1a 中，😀→✅\u00a0\u3000"];
/** What Markdown reads as more than text, mostly at the start of a line. */
const WORDS = [
  "1. ", "2) ", "- ", "+ ", "* ", "# ", "> ", "    ", "\t", "\n", "\r", "https://e.com/a", "http://localhost:1/", "www.e.com", "a@b.co", "a@b_c.co.", "mailto:a@b.co", "xmpp:a@b.co", "https://e.com/(a)", "&amp;", "&#42;", "<b>", "</b>", "<host>", "<br>", "<!-- ", "-->",
  "```", "~~", "**", "---", "===", "[x] ", "☑ ", "[a]: b", "[^a]", "[a](b)", "![a](b)", "| a |", "| - |", "\\", "\u200b", "😀_a_😀", "，然后", "。", "a", " ", ")", ".", "*",
];
const TEXT_PLACES = ([
  s => [p(t(s))], s => [p(t(`中${s}`), t("文", "strong"))], s => [p(t("a"), t(s, "strong"), t("中"))], s => [p(t(s), n("hardBreak"), t(s))], // The first ones are the most important.
  s => [p(t("a"), t(s, "underline"), t(s, raised), t("b"))], s => [p(t("a"), t(s, "em"), t(s, "strike"), t("b"))], s => [p(t("a"), t(s, "code"), t("b", "code", "strong"))], s => [p(t("a"), t(s, link()), t("b"))], s => [p(t("a"), t(s, link(), "code"))], s => [p(t("a", link(`https://e.com/${s}`)))], s => [n("heading", { level: 2 }, t(s))],
  s => [n("bulletList", {}, li(p(t(s))), li(p(t("a")), p(t(s))))], s => [n("taskList", {}, n("taskItem", { state: "TODO" }, t(s)), n("taskItem", { state: "DONE" }, t("b")))], s => [n("table", {}, row(th(p(t(s))), th(p(t(s, link())))), row(td(p(t(s, "strong"))), td(p(t(s)), p(t("b")))))],
  s => [n("codeBlock", { language: "sql" }, t(s))], s => [p(n("mention", { id: "x", text: `@${s}` }), n("status", { text: s }))], s => [n("expand", { title: s }, p(t("a")))], s => [n("mediaSingle", {}, { ...n("media", { type: "external", url: "https://e.com/i", alt: s }), marks: [link()] }), media({ type: "file", id: "1", alt: `a${s}` })],
] as ((text: string) => AdfNode[])[]).map(place => (...parts: string[]) => adf(...place(parts.join(""))));

/** What stands in a line, with everything only ADF has. */
const PIECES: AdfNode[] = [
  t("a"), t(" b ", "strong"), t("c", "code"), t("d", link()), t("https://e.com/a"), t("https://e.com/a|b", link("https://e.com/a|b")), t("，"), t(" "), n("hardBreak"), n("mention", { id: "accountid:x1" }), n("mention", { id: "1", text: "@张三" }), ...[":check_mark:", ":cross_mark:", ":red_star:", ":bufo:"].map(shortName => n("emoji", { shortName, text: shortName })),
  { ...n("emoji", { shortName: ":grinning:", text: "😀" }), marks: [link()] }, n("date", { timestamp: "1766534400000" }), n("status", { text: "DONE", color: "green" }), n("inlineCard", { url: "https://e.com/k" }), n("inlineCard", { url: "/browse/X-1" }), n("inlineCard", { data: { url: "https://e.com/m", name: "N" } }),
  n("mediaInline", { type: "file", id: "9", alt: "a.log" }), n("placeholder", { text: "type" }), n("inlineExtension", { extensionKey: "k", text: "fall" }), n("unknownInline", { text: "u" }, t("v", "strong")), t("w", "underline", { type: "textColor", attrs: { color: "#ff0000" } }), t("x", "strong", "newMark", link()),
  t("y", { type: "textColor", attrs: { color: "#172B4D" } }), t("z", { type: "subsup", attrs: { type: "sub" } }), t("l", { type: "link", attrs: { href: "https://e.com/", title: "T" } }), t("j", link("javascript:x"), "em"), t("f", link("ftp://e.com/f")), t("g", link("tel:1")),
];
const LINE_PLACES = ([
  line => p(...line), line => n("heading", { level: 3 }, ...line), line => n("taskList", {}, n("taskItem", { state: "DONE" }, ...line)), line => n("decisionList", {}, n("decisionItem", {}, ...line)), line => n("panel", { panelType: "info" }, n("taskList", {}, n("taskItem", { state: "TODO" }, ...line))), line => n("table", {}, row(th(p(...line)), th(p(t("o")))), row(td(p(...line)), th(p(...line)))), line => n("unknownBlock", {}, t("i"), ...line),
] as ((line: AdfNode[]) => AdfNode)[]).map(place => (...line: AdfNode[]) => adf(place(line)));

/** Texts whose edge matters, with marks in every order they can have. */
const runs = (texts: string[], marks: (string | AdfMark)[][]) => texts.flatMap(text => marks.map(all => t(text, ...all)));
const MANY_RUNS = runs(["a", " ", " b ", "，", "😀", "_", "\u3000中", "✅", "→中", "a."], [[], ["strong"], ["em"], ["strike"], ["em", "strong"], ["strong", "strike"], ["code"], ["strong", "code"], [link()], ["strong", link()], [link(), "em"], [link("https://e.com/2")], ["code", link()], ["underline"], ["underline", "strong"], [raised, "em"]]);
const FEW_RUNS = [...runs(["a", "→", "，", "😀"], [[], ["strong"], ["em", "strong"], ["strike", "em"], ["code"], [link(), "strong"]]), t(" ", "code", "strong")];

const LEAVES: AdfNode[] = [
  p(t("a")), p(), p(t("☑ b"), n("hardBreak"), n("hardBreak"), t("c")), { ...p(t("d")), marks: [{ type: "alignment", attrs: { align: "center" } }] }, n("heading", { level: 2 }, t("e"), n("hardBreak"), t("f")), n("codeBlock", { language: "sql" }, t("  g\n\n h")), n("rule"), media({ type: "external", url: "https://e.com/i", alt: "i" }),
  media({ type: "file", id: "1", alt: "j.png" }), n("blockCard", { url: "https://e.com/l" }), n("blockquote", {}, p(t("v"))), n("extension", { extensionKey: "k", text: "m" }), n("table", { width: 9 }, row(th(p(t("n"))), th(p(t("o")))), row(td(p(t("q")), p(t("r"))), td())),
];
const HOLDERS: ((...blocks: AdfNode[]) => AdfNode)[] = [
  (...blocks) => n("blockquote", {}, ...blocks), (...blocks) => n("panel", { panelType: "info" }, ...blocks), (...blocks) => n("expand", { title: "T" }, ...blocks), (...blocks) => n("bulletList", {}, li(...blocks), li(p(t("s")))), (...blocks) => n("orderedList", { order: 3 }, li(...blocks)),
  (...blocks) => n("table", {}, row(td(...blocks), td(p(t("u"))))), (...blocks) => n("table", {}, row(th(...blocks))), (...blocks) => n("layoutSection", {}, n("layoutColumn", { width: 50 }, ...blocks)),
];

/** Every document of `size` blocks, next to each other and in each other. */
function forests(size: number): AdfNode[][] {
  if (size === 0) return [[]];
  return Array.from({ length: size }, (_, rest) => rest).flatMap(rest => {
    const heads = rest === size - 1 ? LEAVES : forests(size - rest - 1).flatMap(inner => HOLDERS.map(holder => holder(...inner)));
    return heads.flatMap(head => forests(rest).map(tail => [head, ...tail]));
  });
}

/** Rows of one or two cells of every kind and size. */
const CELLS = ["tableHeader", "tableCell"].flatMap(type => [[1, 1], [2, 1], [1, 2], [2, 2]].map(([colspan, rowspan]) => n(type, { colspan, rowspan }, p(t("a")))));
const ROWS = [...CELLS.map(cell => row(cell)), ...CELLS.flatMap(one => CELLS.map(other => row(one, other)))];
/** The texts are told apart by their order. */
const lettered = (json: string) => [..."bcdef"].reduce((json, letter) => json.replace('"text":"a"', `"text":"${letter}"`), json);

const up = (to: number, from = 1) => Array.from({ length: to - from + 1 }, (_, i) => i + from);
/** For every size a check, those larger than `most` only on demand. */
const checks = (wrong: Check["wrong"], what: string, sizes: number[], most: number, domain: (size: number) => Domain<string>): Check[] =>
  sizes.map(size => ({ name: `back: ${size} ${what}`, full: size > most, domain: () => domain(size), wrong }));

export const BACK: Check[] = [
  ...checks(wrongFromWiki, `of ${WIKI.length} pieces of wiki markup`, up(3), 2, size => sources(WIKI, size)),
  ...checks(wrongFromWiki, `of ${FEW.length} pieces of wiki markup`, up(4, 3), 3, size => sources(FEW, size)),
  ...checks(wrongFromWiki, `of ${FEW.length} pieces of wiki markup, everywhere`, up(3), 2, size => inPlaces(FEW, size, WIKI_PLACES)),
  ...checks(wrongFromWiki, "blocks of wiki markup, everywhere", up(3), 2, size => inPlaces(WIKI_BLOCKS, size, WIKI_AROUND)),
  ...checks(wrongFromAdf, `of ${SIGNS.length} characters, everywhere in ADF`, up(3), 2, size => inPlaces(SIGNS, size, TEXT_PLACES)),
  ...checks(wrongFromAdf, `of ${WORDS.length} pieces of Markdown as text in ADF`, up(3), 2, size => inPlaces(WORDS, size, TEXT_PLACES.slice(0, 4))),
  ...checks(wrongFromAdf, "pieces of a line of ADF, everywhere", up(3), 2, size => inPlaces(PIECES, size, LINE_PLACES)),
  ...checks(wrongFromAdf, `of ${MANY_RUNS.length} texts with marks`, up(2), 2, size => inPlaces(MANY_RUNS, size, LINE_PLACES.slice(0, 1))),
  ...checks(wrongFromAdf, "of 112 texts with marks", [3], 2, size => inPlaces(MANY_RUNS.slice(0, 112), size, LINE_PLACES.slice(0, 1))),
  ...checks(wrongFromAdf, `of ${FEW_RUNS.length} texts with marks`, up(4, 3), 3, size => inPlaces(FEW_RUNS, size, LINE_PLACES.slice(0, 1))),
  ...checks(wrongFromAdf, "blocks of ADF, in each other as well", up(4), 3, size => inPlaces(forests(size), 1, [blocks => adf(...blocks)])),
  ...checks(wrongFromAdf, "rows of a table with cells of every size", [2], 2, size => inPlaces(ROWS, size, [(...rows) => lettered(adf(n("table", {}, ...rows, row(td(p(t("y"))), td(p(t("z")))))))])),
  { name: "there and back: examples", domain: () => ({ size: DOCUMENTS.length, at: index => DOCUMENTS[index] }), wrong: wrongAfterBoth },
  ...checks(wrongAfterBoth, `of ${MARKDOWN.length} pieces of Markdown, there and back`, up(3), 2, size => sources(MARKDOWN, size)),
  ...checks(wrongAfterBoth, `of ${NARROW.length} characters everywhere, there and back`, up(3), 1, size => texts(NARROW, size)),
  ...checks(wrongAfterBoth, "words and formats everywhere, there and back", up(3), 2, size => lines(size)),
  ...checks(wrongAfterBoth, "blocks of Markdown, there and back", up(4), 3, size => documents(size)),
];

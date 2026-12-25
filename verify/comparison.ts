// Tests for the files everything else relies on. What is right comes from somewhere else each time:
//   comparing   Whether two documents mean the same: readings of many Markdown sources, and documents
//               changed in every single place. The second opinion knows the answers.
//   resolving   What a tree means after `resolve`. The second opinion reads the tree as it was before.
//   parsing     Which tree a Markdown source has. Another parser knows.
//   converting  Whether what is reported is all that differs. The check of the conversions knows.
import { isDeepStrictEqual } from "node:util";
import type { Nodes, PhrasingContent, Root, RootContent } from "mdast";
import type { AdfNode } from "../src/adf/adf.ts";
import { toAdf, withPlainCode } from "../src/adf/from-gfm.ts";
import type * as Parser from "../src/gfm/parse.ts";
import { parseMarkdown } from "../src/gfm/parse.ts";
import type * as Resolver from "../src/gfm/resolve.ts";
import { resolve } from "../src/gfm/resolve.ts";
import type * as Comparison from "../src/validator/meaning.ts";
import type { Tolerated } from "../src/validator/meaning.ts";
import { ofAdf, ofMarkdown, same } from "../src/validator/meaning.ts";
import { toWiki } from "../src/wiki/from-adf.ts";
import { readWiki } from "../src/wiki/read.ts";
import type * as Conversion from "./conversion.ts";
import { addresses, codes, documents, DOCUMENTS, EMPHASIS, gaps, lines, linked, longTexts, MARKDOWN, mixedMarkdown, neighbours, RARE, sources, tasks, texts, WIDE } from "./domains.ts";
import type { Domain } from "./domains.ts";
import { edits, markdownEdits, TAGS } from "./edits.ts";
import { reference } from "./reference.ts";
import { agree, identical, notesOfAdf, notesOfMarkdown } from "./second.ts";

/** Many inputs, more of them for a larger size, and whether a module with the code under test gets one of them right. */
type Test<Module, One extends { name: string }> = { cases: (size: number) => Iterable<One>; right: (module: Module) => (one: One) => boolean };

/** What the second opinion writes down. */
type Notes = ReturnType<typeof notesOfMarkdown>;
/**
 * A way to compare. `tolerated` is what `same` in `src/validator/meaning.ts` is told, and `second` is the same question for the second opinion.
 * `joins` is whether it is about wiki markup, where a list goes on counting after a paragraph and links have no code.
 */
type Way = { joins: boolean; tolerated?: Tolerated; second: (meant: Notes, shown: Notes) => boolean };
const WIKI: Way = { joins: true, second: agree };
const ADF: Way = { joins: false, tolerated: new Set(["alignment", "imageLine", "title", "codeFormat"]), second: agreeInAdf };
const STRICT: Way = { joins: false, tolerated: new Set(), second: identical };
const WAYS = [WIKI, ADF, STRICT];

/** Whether nothing differs but what ADF has no place for: what `more` says of tables, titles and images in a line, and formatting on code. */
function agreeInAdf(meant: Notes, shown: Notes): boolean {
  const kept = (notes: Notes) => notes.map(note => {
    const looks = note.looks.split(",").filter((look, _, all) => !all.includes("code") || ["code", "high", "low"].includes(look)).join();
    const more = note.at.endsWith("code") ? note.more : note.at.endsWith("image") ? JSON.parse(note.more.replace(/^shares its line: /, ""))[0] : "";
    return { ...note, looks, more };
  });
  return identical(kept(meant), kept(shown));
}

/** `adf` or `other` is what is compared with `tree`. `same` gives the right answer for each of the WAYS. */
type Case = { name: string; tree: Root; newline: "break" | "space"; adf?: AdfNode[]; other?: Root; same: () => boolean[] };

const orNothing = <T>(get: () => T): T | undefined => {
  try {
    return get();
  } catch {
    return undefined;
  }
};

/** What cannot be read never means the same. */
export const orFalse = (answer: () => boolean): boolean => {
  try {
    return answer();
  } catch {
    return false;
  }
};

/** The right answers, which are only looked for when somebody asks. `notes` gives what the second opinion writes down of both sides. */
const right = (notes: (joins: boolean) => [meant: Notes, shown: Notes]): (() => boolean[]) => {
  let answers: boolean[] | undefined;
  return () => {
    if (answers) return answers;
    const all = new Map([true, false].map(joins => [joins, orNothing(() => notes(joins))]));
    return (answers = WAYS.map(({ joins, second }) => {
      const found = all.get(joins);
      return found !== undefined && second(...found);
    }));
  };
};

const MORE_DOCUMENTS = [
  "[m](<mailto:a\\<b\\>c@e.com>)", // Signs in an address that a browser encodes in most places, but not here.
  "| a | b |\n| :- | - |\n| c | d |", // On the left is where a column is that says nothing.
  // The signs [ ] | at both ends of a link, with other formatting and line breaks between them and the rest of it.
  ...["[*a*\\|](https://e.com/)", "[\\|*a*](https://e.com/)", "[a<br>\\|](https://e.com/)", "[\\|<br>a](https://e.com/)", "[a<br>~~\\|~~<br>\\|](https://e.com/)", "[*\\|*<br>\\|](https://e.com/)", "[a\n\\|](https://e.com/)"],
];

function* cases(size: number): Generator<Case> {
  yield* languages();
  yield* descriptions();
  yield* withLineEnds(size, "break");
  // Without a line end in a text, both ways are the same.
  for (const one of withLineEnds(size, "space")) if (hasLineEnd(one.tree) || (one.other && hasLineEnd(one.other))) yield one;
}

function* withLineEnds(size: number, newline: "break" | "space"): Generator<Case> {
  for (const markdown of [...DOCUMENTS, ...MORE_DOCUMENTS]) yield* changed(markdown, newline);
  yield* tags(newline);
  for (const markdown of upTo(size)) yield* readings(markdown, newline);
}

/** Names of code languages, most of which mean the same as another one. */
const LANGUAGES = [
  "", "text", "txt", "plain", "plaintext", "none", "shell", "bash", "sh", "zsh", "console", "javascript", "js", "jsx", "mjs", "typescript", "ts", "tsx", "python", "py", "go", "golang", "ruby", "rb", "rust", "rs",
  "kotlin", "kt", "c", "c++", "cpp", "csharp", "c#", "cs", "objective-c", "objc", "powershell", "ps1", "sql", "SQL", "mysql", "json", "jsonc", "json5", "html", "htm", "xml", "svg", "css", "sass", "scss", "yaml", "~", "constructor",
];

/** Whether a block of code in one language is the same in another one. */
function* languages(): Generator<Case> {
  for (const lang of LANGUAGES) {
    const tree: Root = { type: "root", children: [{ type: "code", value: "a", lang }] };
    for (const language of LANGUAGES) {
      const adf: AdfNode[] = [{ type: "codeBlock", attrs: { language }, content: [{ type: "text", text: "a" }] }];
      yield { name: `code in ${JSON.stringify(lang)} and in ${JSON.stringify(language)}`, tree, newline: "break", adf, same: right(joins => [notesOf(tree, "break", joins), notesOfAdf(adf, !joins)]) };
    }
  }
}

/** Whether one description of an image is the same as another one. */
function* descriptions(): Generator<Case> {
  const all = [undefined, "", "a", "ab", "a b", " a b", "a b ", "a  b", "a \t\nb", "a b c", "a  b  c", "a~b", "s", 'a "b"'];
  for (const [alt, title] of [...all.map(alt => [alt]), ["a", "b"]]) {
    const tree: Root = { type: "root", children: [{ type: "paragraph", children: [{ type: "image", url: "https://e.com/i", alt, title }] }] };
    for (const other of all) {
      const adf: AdfNode[] = [{ type: "mediaSingle", content: [{ type: "media", attrs: { type: "external", url: "https://e.com/i", alt: other } }] }];
      yield { name: `an image of ${JSON.stringify([alt, title])} and of ${JSON.stringify(other)}`, tree, newline: "break", adf, same: right(joins => [notesOf(tree, "break", joins), notesOfAdf(adf, !joins)]) };
    }
  }
}

/** Whether it matters what a line end in a text becomes. */
const hasLineEnd = (node: Nodes): boolean => (node.type === "text" ? /\n/.test(node.value ?? "") : "children" in node && (node.children ?? []).some(hasLineEnd));

/** Whether a tag means the same as its text, in a line and alone. */
function* tags(newline: "break" | "space"): Generator<Case> {
  // The last two look as if they ended at once, but only the second one ends.
  for (const value of [...TAGS, "<!---!>", "<!---!> x -->"]) {
    for (const place of [(node: PhrasingContent) => ({ type: "paragraph" as const, children: [{ type: "text" as const, value: "a " }, node] }), (node: PhrasingContent) => node as RootContent]) {
      const tree: Root = { type: "root", children: [place({ type: "html", value })] };
      for (const text of [value, " ", "x"]) {
        const line = place({ type: "text", value: text });
        const other: Root = { type: "root", children: [line.type === "paragraph" ? line : { type: "paragraph", children: [line as PhrasingContent] }] };
        yield { name: `${JSON.stringify(value)} and the text ${JSON.stringify(text)}`, tree, newline, other, same: right(joins => [notesOfMarkdown(tree, newline, joins), notesOfMarkdown(other, newline, joins)]) };
      }
    }
  }
}

/** A Markdown source and what it is written as: in ADF, and in wiki markup if that shows something else. */
function* readings(markdown: string, newline: "break" | "space"): Generator<Case & { adf: AdfNode[] }> {
  const tree = parseMarkdown(markdown);
  const written = [() => withPlainCode(toAdf(resolve(tree), newline)), () => readWiki(toWiki(toAdf(resolve(tree, { join: true }), newline)))].map(write => orNothing(() => plain(write())));
  for (const [i, adf] of written.entries()) {
    if (!adf || (i > 0 && isDeepStrictEqual(adf, written[0]))) continue;
    yield { name: `${JSON.stringify(markdown)} ${i === 0 ? "in ADF" : "in wiki markup"}`, tree, newline, adf, same: right(joins => [notesOf(tree, newline, joins), notesOfAdf(adf, !joins)]) };
  }
}

function* changed(markdown: string, newline: "break" | "space"): Generator<Case> {
  const tree = parseMarkdown(markdown);
  for (const read of readings(markdown, newline)) {
    yield read;
    for (const { name, document } of edits(read.adf as Parameters<typeof edits>[0])) {
      const adf = document as AdfNode[];
      yield { name: `${read.name}, ${name}`, tree, newline, adf, same: right(joins => [notesOf(tree, newline, joins), notesOfAdf(adf, !joins)]) };
    }
  }
  // What has no meaning is not even the same as itself.
  yield { name: `${JSON.stringify(markdown)} and itself`, tree, newline, other: tree, same: right(joins => [notesOf(tree, newline, joins), notesOf(tree, newline, joins)]) };
  const children = JSON.parse(JSON.stringify(resolve(tree, { join: true }).children, (key, value) => (key === "position" ? undefined : value)));
  for (const { name, document } of markdownEdits(children)) {
    const other = { type: "root", children: document } as unknown as Root;
    yield { name: `${JSON.stringify(markdown)}, ${name}`, tree, newline, other, same: right(joins => [notesOf(tree, newline, joins), notesOfMarkdown(other, newline, joins)]) };
  }
}

/** The notes of the last tree, which is compared with many others. */
const last = new Map<string, { tree: Root; notes: Notes }>();
function notesOf(tree: Root, newline: "break" | "space", joins: boolean): Notes {
  const key = `${newline} ${joins}`;
  let found = last.get(key);
  if (found?.tree !== tree) last.set(key, (found = { tree, notes: notesOfMarkdown(tree, newline, joins) }));
  return found!.notes;
}

/** How the comparison under test answers. */
function answers({ ofMarkdown, ofAdf, same }: typeof Comparison): (one: Case) => boolean {
  type Meanings = ReturnType<typeof ofMarkdown>;
  const last = new Map<boolean, { tree: Root; newline: string; meant: Meanings | undefined }>();
  return ({ tree, newline, adf, other, same: expected }) => {
    const shownIn = orNothing(() => adf && ofAdf(adf));
    const sides = new Map([true, false].map(join => {
      let found = last.get(join);
      if (found?.tree !== tree || found.newline !== newline) last.set(join, (found = { tree, newline, meant: orNothing(() => ofMarkdown(resolve(tree, { join }), newline)) }));
      return [join, [found!.meant, other ? orNothing(() => ofMarkdown(resolve(other, { join }), newline)) : shownIn]];
    }));
    const answers = expected();
    // To throw is no answer. The library would not catch it.
    return orFalse(() => WAYS.every(({ joins, tolerated }, i) => {
      const [meant, shown] = sides.get(joins)!;
      return (meant !== undefined && shown !== undefined && same(meant, shown, tolerated)) === answers[i];
    }));
  };
}

export const comparing: Test<typeof Comparison, Case> = { cases, right: answers };

/** ProseMirror writes attributes that are not set as null. */
const plain = (nodes: AdfNode[]): AdfNode[] => JSON.parse(JSON.stringify(nodes, (_, value) => (value === null ? undefined : value)));

/* Resolving. */

/** `shown` is what the tree shows, if ADF has nodes for it. `same` is whether that is what it means. */
type Resolved = { name: string; markdown: string; parsed: Root; way: Way; shown?: AdfNode[]; same: boolean };

export const resolving: Test<typeof Resolver, Resolved> = {
  *cases(size) {
    for (const markdown of every(DOCUMENTS, INSIDE, sources(STEPS, 3), sources(TAGGED, 4), sources(REFERRING, 4), upTo(size))) {
      const parsed = parseMarkdown(markdown);
      for (const tree of [parsed, bare(parsed)]) for (const way of WAYS) {
        const shown = orNothing(() => toAdf(shownTags(resolvedFor(way, tree, resolve)), "break"));
        const same = orFalse(() => {
          const meant = notesOfMarkdown(shownTags(tree), "break", way.joins);
          return !shown || way.second(meant, notesOfAdf(shown, !way.joins));
        });
        yield { name: JSON.stringify(markdown), markdown: linesOf(markdown), parsed: frozen(tree), way, shown, same };
      }
    }
  },
  right: ({ resolve }) => ({ markdown, parsed, way, shown, same: expected }) => orFalse(() => {
    const root = resolvedFor(way, parsed, resolve);
    if (!isPlaced(root, markdown, parsed.position !== undefined) || textIn(root) !== textIn(parsed)) return false;
    return expected === orFalse(() => {
      const meant = ofMarkdown(shownTags(root), "break");
      return !shown || same(meant, ofAdf(shown), way.tolerated);
    });
  }),
};

/** As `src/index.ts` calls it. */
const resolvedFor = ({ joins }: Way, tree: Root, resolve: typeof Resolver.resolve) => (joins ? resolve(tree, { join: true }) : resolve(tree));

/** Lists that go on counting or do not, and all that can stand between them. */
const STEPS = ["1. a", "1. a\n2. b", "2. c", "3. c\n4. d", "- e", "f", "    g", "[h]: https://e.com/", "<!-- i -->", "<br>", "# j", "> k"].map(block => `${block}\n\n`);
/** Lists that go on several times and tags, alone and in everything that holds blocks. */
const INSIDE = ["1. a\n\nb\n\n2. c\n\nd\n\n3. e\n\n# f", "<b>\n\na\n\n</b>"].flatMap(text => ["", "> ", "- ", "[^1]: "].map(sign => sign + text.replaceAll("\n", `\n${sign === "> " ? sign : sign && "    "}`)));
/** Tags in and around each other. */
const TAGGED = ["<b>", "</b>", "<I >", "</i>", "<code>", "</code>", "a", "\n", "*c*", "<x>", "</x>", "<!A <b>"];
/** Addresses that stand elsewhere, some of them twice, and what uses them. */
const REFERRING = ["[a][1]", "[*b*][]", "![c][1]", "[1]", "[![c][1]][1]", "\n\n[1]: https://e.com/1\n\n", "\n\n[1]: https://e.com/2 \"t\"\n\n", "\n\n> [b]: https://e.com/3\n\n"];

/** Every source of up to `size` pieces of Markdown. */
const upTo = (size: number) => every(...Array.from({ length: size }, (_, i) => sources(MARKDOWN, i + 1)));

function* every(...lists: (Iterable<string> | Domain<string>)[]): Generator<string> {
  for (const list of lists) {
    if ("at" in list && "size" in list) for (let i = 0; i < list.size; i++) yield list.at(i);
    else yield* list as Iterable<string>;
  }
}

/** The Markdown that places are about: one kind of line end, no mark at the start, and the sign for what is no character in place of NUL (GFM 2.3). */
const linesOf = (markdown: string) => markdown.slice(markdown.startsWith("\ufeff") ? 1 : 0).split(/\r\n|\r|\n/).join("\n").split("\0").join("\ufffd");

/** The same tree without anything that need not be there, and with every text in two pieces. */
function bare(root: Root): Root {
  const cut = (node: Nodes): Nodes[] => {
    const [first, ...rest] = node.type === "text" ? node.value : "";
    return rest.length > 0 ? [{ type: "text", value: first }, { type: "text", value: rest.join("") }] : [node];
  };
  return JSON.parse(JSON.stringify(root, (key, value) => {
    if (key === "position" || value === null || (key === "start" && value === 1)) return undefined;
    return key === "children" ? value.flatMap(cut) : value;
  }));
}

/** With <x> in italics. It stands for all tags that nothing can show, so that what is around it can still be compared. */
function shownTags<N extends Nodes>(node: N): N {
  if (node.type === "html" && /^<\/?x>$/.test(node.value)) return { type: "emphasis", children: [{ type: "text", value: node.value }] } as Nodes as N;
  return "children" in node ? { ...node, children: node.children.map(shownTags) } : node;
}

/** All text, wherever it stands, without the tags that may belong together. Code has a text of its own, and nothing in it. */
const textIn = (node: Nodes): string => (node.type === "inlineCode" ? node.value : "children" in node ? node.children.map(textIn).join("") : "value" in node && !(node.type === "html" && /^<\/?[a-z]+\s*>$/i.test(node.value)) ? node.value : "");

/** A tree that is an input for every broken version must stay as it is. */
function frozen<T>(value: T): T {
  if (typeof value === "object" && value !== null) Object.values(Object.freeze(value)).forEach(frozen);
  return value;
}

/** Whether nodes that were put together from others say that they reach from the first one to the last one. */
function isPlaced(node: Nodes, markdown: string, known: boolean): boolean {
  if ("children" in node && !node.children.every(child => isPlaced(child, markdown, known))) return false;
  const source = node.position && markdown.slice(node.position.start.offset, node.position.end.offset);
  if (!known) return source === undefined;
  switch (node.type) {
    case "list":
      // The parser counts empty lines after a list in, with the signs of the quotes around it.
      const [first, last] = [node.children[0].position!, node.children.at(-1)!.position!];
      return node.position!.start.offset === first.start.offset && node.position!.end.offset! >= last.end.offset! && /^[\s>]*$/.test(markdown.slice(last.end.offset, node.position!.end.offset));
    case "strong": case "emphasis": case "delete": case "underline": case "subscript": case "superscript": case "inlineCode":
      return source !== undefined && /^([*_~`])[^]*\1$|^<([a-z]+)\s*>[^]*<\/\2\s*>$/i.test(source);
    default:
      return true;
  }
}

/* Parsing. */

/**
 * Whether every text is what stands at its place, a link is around its text, and indented code does not end in a blank line. Not about other blocks: for micromark an item with code that has no end
 * reaches into the next item. Nothing uses where it ends.
 */
function isWhereItSays(node: Nodes, markdown: string): boolean {
  const { start, end } = node.position!;
  const isPoint = ({ line, column, offset }: typeof start) => {
    const lines = markdown.slice(0, offset).split("\n");
    return line === lines.length && column === lines.at(-1)!.length + 1;
  };
  if (!isPoint(start) || !isPoint(end)) return false;
  if (node.type === "text") {
    if (node.value === "") return false;
    // Line ends lose the spaces and signs of quotes next to them. In the address of a page, nothing is an escape.
    const seen = (text: string) => text.replaceAll(/[\s>]/g, "");
    const source = markdown.slice(start.offset, end.offset);
    const read = source.replaceAll(/\\([!-/:-@[-`{-~])|&(amp|lt|gt|nbsp|mp|#32|#42);/g, (_, sign, name) => sign ?? { amp: "&", lt: "<", gt: ">", nbsp: " ", mp: "\u2213", "#32": " ", "#42": "*" }[name as string]);
    return [source, source.replaceAll("\\|", "|"), read].some(text => seen(text) === seen(node.value));
  }
  if (node.type === "code" && !/^\s*(`{3}|~{3})/.test(markdown.slice(start.offset))) return markdown.slice(start.offset, end.offset).split("\n").length === node.value.split("\n").length;
  if (node.type === "link" && !node.children.every(({ position }) => position!.start.offset! >= start.offset! && position!.end.offset! <= end.offset!)) return false;
  return !("children" in node) || node.children.every(child => isWhereItSays(child, markdown));
}

type Parsed = { name: string; markdown: string };

/** Every sign a list can start with, where a paragraph could go on instead, and the mark for the order of bytes where it is text. */
const MARKED = [..."*+-", ...[..."0123456789"].map(digit => `${digit}2. b`)].flatMap(item => [`    a\n${item}`, `a\n> ${item}`]).concat("a\ufeffb", "a\0b\0");

/** Every sign that could decide whether emphasis opens or closes, next to it on both sides. */
const NEXT_TO_EMPHASIS = [...Array.from({ length: 0x7f - 0x20 }, (_, i) => String.fromCharCode(0x20 + i)), ..."\t\f\v\u00a0\u2028\u2029\u3000。“、€→", "\u{10100}", "\u{1f600}"];
/** Emphasis that is too long for `EMPHASIS`, alone and in a link. */
const LONG_EMPHASIS = [
  "~~\na~~", "\\~~a~", "a\\~~b~", "a*~~b*", "a*~~b~~*", "~a~~b~~", "***a***", "****a**** b*", "*a* ~~b *c~~ d*", "*a ~~b* c~~", "**a*b****",
  // What closes nothing keeps later ones of the same length from what is before it, even if it is gone by then.
  "*a _b**c_ d**", "*a _b**c_ d*", "*a ~b**c~ d**", "_a *b__c* d__", "**a _b*c_ d*", "*a _b**c_ d__",
];
const SIGNS = [
  ...NEXT_TO_EMPHASIS.flatMap(char => ["*", "_", "~~"].flatMap(sign => [`a${sign}${char}b${sign}`, `${sign}b${char}${sign}a`, `a${char}${sign}b${sign}`, `${sign}b${sign}${char}a`])),
  ...LONG_EMPHASIS.flatMap(text => [text, `[${text}](x)`, `![${text}](x)`, `*[${text}](x)*`]),
];

/** Addresses of mail in texts that are longer in the source, and in more than one line. */
const MAIL = ["a\\_b@c.de f", "\\*a@b.cd\\*", "&amp;a@b.cd&#42;e@f.gh", "a\nb c@d.ef\ng h@i.jk l", "> a\n>   b@c.de f\n> g@h.ij", "- a\n  b@c.de &lt;f@g.hi\\>", "*a b@c.de* f@g.hi", "| a@b.cd\\|e@f.gh | \\_i@j.kl |\n| - | - |", "\u{1f600} a@b.cd \u{1f600}\ne@f.gh"];

/** Blank lines after indented code, with every way to indent it, and two ways to break a line in an image. */
const BLANK_ENDS = [
  ...["    t", "\ta", ">\t\ta", "-\t\ta", ">      a"].flatMap(code => ["", "\n     ", "\n\t\t", "\n    \t", "\n>\t\t\t", "\n>        "].flatMap(blank => [code + blank, `${code}${blank}\n\nb`])),
  "![a  \nb](x)", "![a\\\nb](x)",
];

export const parsing: Test<typeof Parser, Parsed> = {
  *cases(size) {
    for (const markdown of every(DOCUMENTS, MARKED, texts(WIDE, 1), upTo(size), linked(3), sources(EMPHASIS, 4), sources(EMPHASIS, 5), SIGNS, longTexts(size * 10_000), mixedMarkdown(size * 10_000), addresses(2), MAIL, BLANK_ENDS, RARE, neighbours(), some(tasks(), 29))) yield { name: JSON.stringify(markdown), markdown };
  },
  right: ({ parseMarkdown, plainLines }) => ({ markdown }) => {
    const plain = linesOf(markdown);
    if (orNothing(() => plainLines(markdown)) !== plain) return false;
    return orFalse(() => {
      const root = parseMarkdown(markdown);
      // What it says of places is about the plain one.
      return (markdown === plain || isDeepStrictEqual(root, parseMarkdown(plain))) && reference(plain, () => root).verdict !== "different" && isWhereItSays(root, plain);
    });
  },
};

/* Converting. */

/** What is still wrong after a first part of it was left as its Markdown. */
const REPAIRED = ["1. - a\n     - b\n      > b\n   > c\n   z", "3. - [x] <br>\n     \n     <div>\n     x\n     </div>\n   \n   <div>\n   x\n   </div>"];

/** The module is the check, because it is the one that loads the library. All of its checks ask the same of an input. */
export const converting: Test<typeof Conversion, Parsed> = {
  *cases(size) {
    for (const markdown of every(DOCUMENTS, REPAIRED, upTo(size), texts(WIDE, 1), codes(1), lines(1), lines(2), documents(1), documents(2), documents(3), some(gaps(), 10))) yield { name: JSON.stringify(markdown), markdown };
  },
  right: ({ CONVERTING: [{ wrong }] }) => ({ markdown }) => orFalse(() => wrong(markdown, () => {}) === undefined),
};

/** One of so many. */
const some = ({ size, at }: Domain<string>, step: number): Domain<string> => ({ size: Math.ceil(size / step), at: index => at(index * step) });

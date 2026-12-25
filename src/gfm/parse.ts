import type { Html, InlineCode, Root } from "mdast";
import { fromMarkdown, type Extension as FromMarkdown, type Handle } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { codeIndented, htmlFlow, htmlText, list } from "micromark-core-commonmark";
import { gfm } from "micromark-extension-gfm";
import type { Construct, Extension, State, Tokenizer } from "micromark-util-types";
import { SPACES, trim } from "../util/spaces.ts";
import { addresses, addressLinks, linkMail } from "./addresses.ts";
import { emphasis } from "./emphasis.ts";
import { tables, type Tables } from "./tables.ts";
import { tasks } from "./tasks.ts";
import { everything } from "./tree.ts";

const all = gfm();
/** What micromark has for GFM, without its tables, its bare addresses and what emphasis.ts does. Turned off only, addresses would still cut a text at every letter that one can start with. */
const ofMicromark: Extension = { ...all, flow: {}, insideSpan: {}, text: {} };

/** GitHub Flavored Markdown, with nothing of our own on top. */
export function parseMarkdown(markdown: string): Root {
  const source = plainLines(markdown);
  // The one with `transforms` looks for addresses, and the one for paragraphs for tasks.
  const others = gfmFromMarkdown().filter(({ transforms, exit }) => !transforms && !exit?.paragraph);
  const rules = tables(source);
  const { syntax, tree } = tasks(source, rules);
  const root = fromMarkdown(source, { extensions: [ofMicromark, blocks(rules, source), emphasis, addresses(rules), syntax], mdastExtensions: [others, addressLinks(rules), breaks, literal(rules), tree] });
  linkMail(root, source);
  // GitHub leaves out the spaces around an address, as in [a](<https://e.com/ >).
  for (const node of everything(root)) if ("url" in node) node.url = trim(node.url, SPACES);
  return root;
}

/** Markdown with the same line end everywhere, and without NUL, which is U+FFFD in Markdown. What the parser says of places is about this. */
export const plainLines = (markdown: string) => markdown.replace(/^\ufeff/, "").replaceAll(/\r\n?/g, "\n").replaceAll("\0", "\ufffd");

/**
 * A list that is empty or does not start at 1 cannot interrupt a paragraph. micromark also refuses one
 * after indented code, and at the start of a quote or item that interrupts a paragraph: `a\n> 2. b`.
 */
const listStart: Construct = {
  ...list,
  tokenize(effects, ok, nok) {
    // The last line, or what was opened in this one.
    const before = this.events.findLast(([, token]) => token.type === "chunkFlow" || token._container)?.[1];
    if (before?._container || before?._tokenizer?.currentConstruct?.name === "codeIndented") this.interrupt = false;
    return list.tokenize.call(this, effects, ok, nok);
  },
};

/**
 * On GitHub a tag alone on a line ends the list or quote above it: `- a\n<br>\nz`. micromark looks for the
 * end of the HTML before it ends the list, and by then has put the tag in it. The tag is enough to know.
 */
const htmlStart = ({ startsAt }: Tables, source: string, read: string): Construct => ({
  ...htmlFlow,
  name: "htmlStart",
  tokenize(effects, ok, nok) {
    const { line, offset } = this.now();
    // `<!DOCTYPE html>` is HTML, and `<!doctype html>` is text.
    if (startsAt(line) || isAt(/<![a-z]/y, source, offset)) return nok;
    // Its first check comes right after the whole tag.
    return reading(read, htmlFlow).call(this, this.interrupt ? { ...effects, check: () => ok } : effects, ok, nok);
  },
});

/**
 * For micromark a value without quotes ends at a `/` or `=`. So `<a href=b/c>` would be text, and `<a b=c=d>` or
 * `<a b=c =d>` a tag. Here it gets an `a` for each `/` in one, and for each `=` a `<`, which no tag can have there.
 * The value can be on the next line, after the `>` of a quote.
 */
const withValues = (source: string): string => source.replace(/(=[\s>]*)([^\s"'<]+(?:\s+=)?)/g, (_, before: string, value: string) => before + value.replaceAll("/", "a").replaceAll("=", "<"));

/** Gives a construct the signs of `read` in place of `/` and `=`, up to its end. */
const reading = (read: string, { tokenize }: Construct): Tokenizer =>
  function (effects, ok, nok) {
    let isOver = false;
    const end = (next: State): State => code => {
      isOver = true;
      return next(code);
    };
    const wrap = (state: State): State => code => {
      const next = state(code === SLASH || code === EQUALS ? read.charCodeAt(this.now().offset) : code);
      return next && !isOver ? wrap(next) : next;
    };
    return wrap(tokenize.call(this, effects, end(ok), end(nok)));
  };
const [SLASH, EQUALS] = [..."/="].map(sign => sign.charCodeAt(0));

/** In a line of text, `<!DOCTYPE>` is text, too: GFM 6.10 wants capital letters and a space. */
const tag = (source: string, read: string): Construct => ({
  tokenize(effects, ok, nok) {
    return isAt(/<!(?=[A-Za-z])(?![A-Z]+[ \t\v\f\n])/y, source, this.now().offset) ? nok : reading(read, htmlText).call(this, effects, ok, nok);
  },
});

/** The mark of a footnote in `![^1]`. micromark takes `![ ^1]` for one, too, and looks for it at every `]` in all of the text before, which takes very long. */
function footnoteEnd(source: string): Construct {
  const ends = new Set(Array.from(source.matchAll(/!\[\^[^[\]]+(?=\])/g), match => match.index + match[0].length));
  return {
    ...footnoteInImage,
    tokenize(effects, ok, nok) {
      return ends.has(this.now().offset) ? footnoteInImage.tokenize.call(this, effects, ok, nok) : nok;
    },
  };
}
const [footnoteInImage] = [all.text!["]".charCodeAt(0)]!].flat();

/** `[^1]`, unless it is a link: in `- [x] [^1]: b` the text of the task defines one, and that comes before a footnote of this name. */
const footnote = (source: string): Construct => ({
  tokenize(effects, ok, nok) {
    const name = /\^[^\][]*/y;
    name.lastIndex = this.now().offset + 1;
    // micromark spells the names of links like this, too.
    const link = name.exec(source)?.[0].toLowerCase().toUpperCase();
    return link && this.parser.defined.includes(link) ? nok : footnoteInText.tokenize.call(this, effects, ok, nok);
  },
});
const footnoteInText = [all.text!["[".charCodeAt(0)]!].flat().find(({ name }) => name === "gfmFootnoteCall")!;

function isAt(what: RegExp, source: string, offset: number): boolean {
  what.lastIndex = offset;
  return what.test(source);
}

/**
 * Blank lines at its end are no part of indented code: CommonMark 4.4. micromark keeps those of 5 spaces and more.
 * It also ends the code after its first line, if that line ended a quote or list: `> # a\n    b\n    c`.
 */
const code: Construct = {
  ...codeIndented,
  tokenize(effects, ok, nok) {
    const attempt: typeof effects.attempt = (nextLine, goOn, end) => effects.attempt(pastLazy(nextLine as Construct), goOn, end);
    return codeIndented.tokenize.call(this, { ...effects, attempt }, ok, nok);
  },
  resolve(events, context) {
    const last = events.findLastIndex(([, token]) => token.type === "codeFlowValue" && /[^ \t]/.test(context.sliceSerialize(token)));
    const end = events.pop()!;
    end[1].end = events[last][1].end;
    const blank = events.splice(last + 1);
    for (const [, token] of blank) if (token.type === "codeFlowValue") token.type = "linePrefix";
    return [...events, end, ...blank];
  },
};

/** At the end of a line, only the next one matters. */
const pastLazy = (construct: Construct): Construct => ({
  ...construct,
  tokenize(effects, ok, nok) {
    const { lazy } = this.parser;
    const { line } = this.now();
    return code => {
      const isLazy = lazy[line];
      lazy[line] = false;
      const next = construct.tokenize.call(this, effects, ok, nok)(code);
      lazy[line] = isLazy;
      return next;
    };
  },
});

/** Blocks that micromark reads in another way than cmark-gfm, the parser of GitHub. */
const blocks = (rules: Tables, source: string, read = withValues(source)): Extension => ({
  document: Object.fromEntries([..."*+-0123456789"].map(sign => [sign.charCodeAt(0), listStart])),
  flow: { ["<".charCodeAt(0)]: htmlStart(rules, source, read), null: [rules.table, rules.paragraph] },
  contentInitial: { ["[".charCodeAt(0)]: rules.definition },
  text: { ["<".charCodeAt(0)]: tag(source, read), ["\\".charCodeAt(0)]: rules.escape, ["[".charCodeAt(0)]: footnote(source), ["]".charCodeAt(0)]: footnoteEnd(source) },
  string: { ["\\".charCodeAt(0)]: rules.escape },
  disable: { null: ["htmlFlow", "htmlText", "definition"] },
  // A tab, what it stands for, and a space.
  flowInitial: { [-2]: [rules.indented, code], [-1]: [rules.indented, code], [" ".charCodeAt(0)]: [rules.indented, code] },
});

/** The text of an image has a line end where there is a hard break. Without it two words would be one. */
const onBreak: Handle = function (token) {
  this.enter(this.stack.some(({ type }) => type === "image") ? { type: "text", value: "\n" } : { type: "break" }, token);
};
const breaks: FromMarkdown = { enter: { hardBreakEscape: onBreak, hardBreakTrailing: onBreak } };

/** Code and tags in a line of text, as cmark-gfm has them. micromark keeps the spaces at the start of the lines in them, and `\|` in a table. */
function literal({ textIn }: Tables): FromMarkdown {
  const onExit: Handle = function (token) {
    this.resume();
    const text = textIn(this.sliceSerialize(token), token.start.line);
    const node = this.stack.at(-1) as Html | InlineCode;
    node.value = node.type === "html" ? text : withoutTicks(text);
    this.exit(token);
  };
  return { exit: { codeText: onExit, htmlText: onExit } };
}

/** What is in code: GFM 6.3. */
function withoutTicks(code: string): string {
  const { length } = /`+/.exec(code)![0];
  const text = code.slice(length, -length).replaceAll("\n", " ");
  return text.startsWith(" ") && text.endsWith(" ") && /[^ ]/.test(text) ? text.slice(1, -1) : text;
}

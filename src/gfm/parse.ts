import type { Root } from "mdast";
import { fromMarkdown, type Extension as FromMarkdown, type Handle } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { codeIndented, htmlFlow, htmlText, list } from "micromark-core-commonmark";
import { gfm } from "micromark-extension-gfm";
import { SPACES, trim } from "../util/spaces.ts";
import { addresses, addressLinks, linkMail } from "./addresses.ts";
import { emphasis } from "./emphasis.ts";
import { tasks } from "./tasks.ts";
import { everything } from "./tree.ts";

type Extension = ReturnType<typeof gfm>;
type Construct = typeof list;
type Tokenize = Construct["tokenize"];
type Code = Parameters<ReturnType<Tokenize>>[0];

/** GitHub Flavored Markdown, with nothing of our own on top. */
export function parseMarkdown(markdown: string): Root {
  const source = plainLines(markdown);
  // The one with `transforms` looks for addresses, and the one for paragraphs for tasks.
  const others = gfmFromMarkdown().filter(({ transforms, exit }) => !transforms && !exit?.paragraph);
  const { syntax, tree } = tasks(source);
  const code = codeIn(others);
  const root = fromMarkdown(source, { extensions: [gfm(), blocks, emphasis, addresses, syntax], mdastExtensions: [others, addressLinks, breaks, code, tree] });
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
const htmlStart: Construct = {
  ...htmlFlow,
  name: "htmlStart",
  tokenize: withCapital(function (effects, ok, nok) {
    // Its first check comes right after the whole tag.
    return htmlFlow.tokenize.call(this, this.interrupt ? { ...effects, check: () => ok } : effects, ok, nok);
  }),
};

const tag: Construct = { ...htmlText, name: "tag", tokenize: withCapital(htmlText.tokenize) };

/** `<!DOCTYPE html>` is HTML, and `<!doctype html>` is text: GFM 6.10 wants capital letters. */
function withCapital(tokenize: Tokenize): Tokenize {
  return function (effects, ok, nok) {
    return effects.check(smallDeclaration, nok, tokenize.call(this, effects, ok, nok));
  };
}

const smallDeclaration: Construct = {
  partial: true,
  tokenize(effects, ok, nok) {
    const [less, mark, a, z] = [..."<!az"].map(sign => sign.charCodeAt(0));
    return code => {
      effects.enter("data");
      effects.consume(code);
      return code === less ? second : nok;
    };
    function second(code: Code) {
      if (code !== mark) return nok(code);
      effects.consume(code);
      return third;
    }
    function third(code: Code) {
      effects.exit("data");
      return code !== null && code >= a && code <= z ? ok(code) : nok(code);
    }
  },
};

/** Blank lines at its end are no part of indented code: CommonMark 4.4. micromark keeps those of 5 spaces and more. */
const code: Construct = {
  ...codeIndented,
  resolve(events, context) {
    const last = events.findLastIndex(([, token]) => token.type === "codeFlowValue" && /[^ \t]/.test(context.sliceSerialize(token)));
    const end = events.pop()!;
    end[1].end = events[last][1].end;
    const blank = events.splice(last + 1);
    for (const [, token] of blank) if (token.type === "codeFlowValue") token.type = "linePrefix";
    return [...events, end, ...blank];
  },
};

/** Blocks that micromark reads in another way than cmark-gfm, the parser of GitHub. */
const blocks: Extension = {
  document: Object.fromEntries([..."*+-0123456789"].map(sign => [sign.charCodeAt(0), listStart])),
  flow: { ["<".charCodeAt(0)]: htmlStart },
  text: { ["<".charCodeAt(0)]: tag },
  disable: { null: ["htmlFlow", "htmlText"] },
  // A tab, what it stands for, and a space.
  flowInitial: { [-2]: code, [-1]: code, [" ".charCodeAt(0)]: code },
};

/** The text of an image has a line end where there is a hard break. Without it two words would be one. */
const onBreak: Handle = function (token) {
  this.enter(this.stack.some(({ type }) => type === "image") ? { type: "text", value: "\n" } : { type: "break" }, token);
};
const breaks: FromMarkdown = { enter: { hardBreakEscape: onBreak, hardBreakTrailing: onBreak } };

/** A paragraph loses the spaces at the start of its lines before any code in it is read: GFM 4.8. micromark keeps them in code. */
function codeIn(others: FromMarkdown[]): FromMarkdown {
  // The one for tables, which knows about `\\|` in code.
  const read = others.findLast(({ exit }) => exit?.codeText)!.exit!.codeText!;
  const onCode: Handle = function (token) {
    // Above it is what collects the text.
    const node = this.stack.at(-2)!;
    read.call(this, token);
    const source = this.sliceSerialize(token);
    if (node.type !== "inlineCode" || !source.includes("\n")) return;
    const { length } = /^`+/.exec(source)![0];
    const text = source.slice(length, -length).replaceAll(/\n[ \t]*/g, " ");
    node.value = /^ .*[^ ].* $/.test(text) ? text.slice(1, -1) : text;
  };
  return { exit: { codeText: onCode } };
}

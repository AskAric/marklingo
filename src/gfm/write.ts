// Writes Markdown that every GFM renderer reads as it was meant, those that follow a newer CommonMark as well.
import type { Link, PhrasingContent, Root } from "mdast";
import { gfmToMarkdown } from "mdast-util-gfm";
import { defaultHandlers, toMarkdown } from "mdast-util-to-markdown";
import type { Handle, Join, Options, Unsafe } from "mdast-util-to-markdown";
import { isCode } from "../adf/adf.ts";
import type { AdfMark, AdfNode } from "../adf/adf.ts";

/** The mdast name of each formatting mark. */
const WRAPPERS: Record<string, "strong" | "emphasis" | "delete"> = { strong: "strong", em: "emphasis", strike: "delete" };
/** The tag of each formatting mark that Markdown has no sign for. GitHub shows these, and this library reads them. */
const TAGS: Record<string, string> = { underline: "u", sub: "sub", sup: "sup" };
/** The marks Markdown has, the outer ones first. */
export const MARKS = ["link", ...Object.keys(WRAPPERS), ...Object.keys(TAGS), "code"];

/** In an item, the first row of a table would go on with the quote or list above it. */
const emptyLineBeforeTable: Join = (_, next) => (next.type === "table" ? 1 : undefined);

/** `<1a@b.co>` is a link. mdast-util-to-markdown only escapes a `<` before a letter. */
const beforeMail: Unsafe = { character: "<", after: "[^\\s<>@]+@[^\\s<>@]+>", inConstruct: "phrasing" };

/** Writes the Markdown of a tree. */
export const writeMarkdown = (root: Root): string =>
  toMarkdown(root, { bullet: "-", rule: "_", handlers, join: [emptyLineBeforeTable], unsafe: [beforeMail], extensions: [gfmToMarkdown()] }).replace(/\n$/, "");

/** Turns marks on each piece of text into nested nodes, wrapping the longest runs first. */
export function nest(nodes: AdfNode[], isInBold = false): PhrasingContent[] {
  const out: PhrasingContent[] = [];
  for (let i = 0; i < nodes.length; ) {
    let end = i;
    let longest: AdfMark | undefined;
    for (const mark of nodes[i].marks ?? []) {
      if (mark.type === "code") continue;
      let to = i + 1;
      while (nodes[to]?.marks?.some(other => isSame(other, mark))) to++;
      if (to > end) [longest, end] = [mark, to];
    }
    if (!longest) {
      out.push(leaf(nodes[i++]));
      continue;
    }
    const mark = longest;
    const run = nodes.slice(i, end).map(node => ({ ...node, marks: node.marks!.filter(other => !isSame(other, mark)) }));
    i = end;
    const tag = TAGS[mark.type];
    if (tag) {
      out.push(asIs(`<${tag}>`), ...nest(run, isInBold), asIs(`</${tag}>`));
      continue;
    }
    // Markdown ignores formatting whose edge is a space.
    const [lead, core, tail] = splitEdges(run);
    const children = nest(core, isInBold || mark.type === "strong" || mark.type === "em");
    if (lead) out.push({ type: "text", value: lead });
    if (children.length > 0) out.push(mark.type === "link" ? linkTo(String(mark.attrs!.href), children) : { type: WRAPPERS[mark.type], children });
    if (tail) out.push({ type: "text", value: tail });
  }
  // Bold text that touches italic text, or is in it, may get "_" for "*".
  const isBold = (node: PhrasingContent | undefined) => node?.type === "strong" || node?.type === "emphasis";
  return out.flatMap((node, i) => shield(node, isInBold || isBold(out[i - 2]) || isBold(out[i + 2]), out[i - 1], out[i + 1]));
}

/** The mail addresses that CommonMark allows in `<a@b.co>`. */
const MAIL = /^[^@]+@[a-z\d]([a-z\d-]*[a-z\d])?(\.[a-z\d]([a-z\d-]*[a-z\d])?)*$/i;

/** mdast-util-to-markdown writes `<a@b_c.co>` too, which is no link, but `[…](…)` if there is more than one text. */
function linkTo(url: string, children: PhrasingContent[]): Link {
  const [first] = children;
  const isBroken = children.length === 1 && first.type === "text" && url === `mailto:${first.value}` && !MAIL.test(first.value);
  return { type: "link", url, children: (isBroken ? [...first.value].map(value => ({ type: "text", value })) : children) as Link["children"] };
}

const isSame = (one: AdfMark, other: AdfMark) => one.type === other.type && one.attrs?.href === other.attrs?.href;

function leaf(node: AdfNode): PhrasingContent {
  if (node.type === "hardBreak") return { type: "break" };
  if (node.type === "image") return { type: "image", url: String(node.attrs!.url), alt: String(node.attrs!.alt ?? "") };
  return { type: isCode(node) ? "inlineCode" : "text", value: node.text! };
}

/** Takes the spaces at both ends off a run. */
function splitEdges(run: AdfNode[]): [string, AdfNode[], string] {
  const core = [...run];
  let [lead, tail] = ["", ""];
  const hasSpace = (node: AdfNode | undefined, edge: RegExp) => node?.type === "text" && !isCode(node) && edge.test(node.text!);
  while (hasSpace(core[0], /^\s/)) {
    const rest = core[0].text!.trimStart();
    lead += core[0].text!.slice(0, -rest.length || undefined);
    core.splice(0, 1, ...(rest ? [{ ...core[0], text: rest }] : []));
  }
  while (hasSpace(core.at(-1), /\s$/)) {
    const last = core.pop()!;
    const rest = last.text!.trimEnd();
    tail = last.text!.slice(rest.length) + tail;
    if (rest) core.push({ ...last, text: rest });
  }
  return [lead, core, tail];
}

/**
 * Written as it is. It cannot be a node of HTML, as mdast-util-to-markdown writes no line break before one.
 * mdast does not know the type, hence the casts.
 */
const asIs = (value: string) => ({ type: "asIs", value }) as unknown as PhrasingContent;
/** Stands for the `&` of what looks like `&amp;` in an address, as text never has it. */
const AND = "\ufdd0";
/** GitHub reads `\&amp;` as `&` in an address and in the language of code. It reads `&amp;amp;` as everybody else does. */
function withAnd(write: Handle, key: "url" | "lang"): Handle {
  const marked = (node: Parameters<Handle>[0]) => ({ ...node, [key]: node[key]?.replaceAll(/&(?=#?\w+;)/g, AND) });
  // It escapes a backslash only before a sign that it knows.
  const handle: Handle = (node, ...others) => write(marked(node), ...others).replaceAll(`\\${AND}`, "\\\\&amp;").replaceAll(AND, "&amp;");
  // The first sign, which decides what is escaped before it.
  const { peek } = write as { peek?: Handle };
  return Object.assign(handle, peek && { peek: ((node, ...others) => peek(marked(node), ...others)) as Handle });
}
const handlers = {
  link: withAnd(defaultHandlers.link, "url"), image: withAnd(defaultHandlers.image, "url"), code: withAnd(defaultHandlers.code, "lang"),
  asIs: ({ value }: { value: string }) => value,
  // Its sign has to differ only from a list right above it. An outer list is none, and `* * *` would be a rule.
  list: (node, parent, state, info) => {
    if (parent?.children[0] === node) state.bulletLastUsed = undefined;
    return defaultHandlers.list(node, parent, state, info);
  },
  // After the "-" or "*" of an item, "---" would be one rule with it.
  thematicBreak: (_node, _parent, { stack }) => (stack.includes("listItem") ? "___" : "---"),
} as Options["handlers"];
/** A character spelled so that Markdown sees no letter or sign. */
const reference = (char: string) => asIs(`&#x${char.codePointAt(0)!.toString(16).toUpperCase()};`);

/** 0 for a letter, 2 for a sign, and 1 for "→" or an emoji, which GFM takes for a letter and CommonMark since 0.31 for a sign. */
const signOf = (char: string) => (/[$+<=>^`|~\p{P}]/u.test(char) ? 2 : /\p{S}/u.test(char) ? 1 : 0);

/**
 * `**a.**b` is not bold, as there is a sign inside and a letter outside. mdast-util-to-markdown spells the "b"
 * as a reference then, but only by the rules of CommonMark. This does it wherever one of the two needs it.
 * A "_" wants a sign outside in any case.
 */
function shield(node: PhrasingContent, mayBeUnderscore: boolean, before?: PhrasingContent, after?: PhrasingContent): PhrasingContent[] {
  // GitHub looks past the "~" next to bold text.
  if (node.type === "delete") {
    const last = node.children.length - 1;
    return [{ ...node, children: node.children.flatMap((child, i) => shield(child, mayBeUnderscore, i === 0 ? before : undefined, i === last ? after : undefined)) }];
  }
  if (node.type !== "text") return [node];
  const isBroken = (next: PhrasingContent | undefined, edge: 0 | -1, char = " ") => {
    if (next?.type !== "strong" && next?.type !== "emphasis" && next?.type !== "delete") return false;
    const inside = next.children.at(edge)!;
    return /\S/.test(char) && signOf(char) < (inside.type === "text" && !mayBeUnderscore ? signOf([...inside.value].at(edge)!) : 2);
  };
  const chars = [...node.value];
  const first = isBroken(before, -1, chars[0]) ? [reference(chars.shift()!)] : [];
  const last = isBroken(after, 0, chars.at(-1)) ? [reference(chars.pop()!)] : [];
  // It also leaves a "_" next to an emoji as it is.
  const parts = chars.join("").split(/((?<=[\u{10000}-\u{10ffff}])_(?=\S)|(?<=\S)_(?=[\u{10000}-\u{10ffff}]))/u);
  return [...first, ...parts.flatMap((value, i): PhrasingContent[] => (i % 2 ? [reference(value)] : value ? [{ type: "text", value }] : [])), ...last];
}

// Bare addresses as GitHub finds them: extensions/autolink.c of cmark-gfm. micromark has other rules for where one ends, and
// mdast-util-gfm looks for more of them in the finished tree. This is in place of both, because with them:
//
// - `https://e.com/a_(Inc.)` and `https://e.com/a[1],b` end too early, and so link to another page.
// - `[https://e.com/a]` is a link. On GitHub no web address is one after a `[` that is still open.
// - `mailto:a@e.com` is a link without its `mailto:`, and `[a@e.com]` and `x/a@e.com` are links without a position.
//
// What looks odd here is so on GitHub: `ftp://` counts, `www. ` links to `http://www`, and mail is found after a `[` too.
import type { Nodes, Paragraph, PhrasingContent, Text } from "mdast";
import { fromMarkdown, type Extension as FromMarkdown } from "mdast-util-from-markdown";
import type { attention } from "micromark-core-commonmark";
import type { gfm } from "micromark-extension-gfm";
import { PUNCTUATION, SPACE } from "./emphasis.ts";

type Position = NonNullable<Text["position"]>;
type Chunk = ReturnType<ThisParameterType<typeof attention.tokenize>["sliceStream"]>[number];

/** A kind of token that micromark does not know. */
const ADDRESS = "address" as "autolink";

/** Finds `https://`, `http://`, `ftp://` and `www.`: url_match() and www_match(). */
const web: typeof attention = {
  name: "address",
  tokenize(effects, ok, nok) {
    return code => {
      const start = this.now();
      const [scheme] = /^(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|[Ff][Tt][Pp]:\/\/|www\.)/.exec(this.sliceSerialize({ start, end: { ...start, _bufferIndex: start._bufferIndex + 8 } })) ?? [];
      const before = (this.previous ?? 0) > 0 ? String.fromCharCode(this.previous!) : " ";
      if (!scheme || (scheme === "www." ? /[^\t-\r *_~(]/ : /[A-Za-z]/).test(before)) return nok(code);
      let left = sizeOf(this.sliceStream({ start, end: { ...start, _index: Infinity, _bufferIndex: 0 } }), scheme);
      // Where an address was found, no bracket was open.
      const near = left && this.events.findLast(([, { type, _balanced }]) => type === ADDRESS || (/^label(Link|Image)$/.test(type) && !_balanced));
      if (!left || (near && near[1].type !== ADDRESS)) return nok(code);
      const rest: typeof ok = code => {
        if (left-- === 0) return effects.exit(ADDRESS), ok(code);
        effects.consume(code);
        return rest;
      };
      effects.enter(ADDRESS);
      return rest(code);
    };
  },
};

/** The length of the address that a line starts with, or 0. The line is in pieces, and `null` is after the last one of a block. */
function sizeOf(line: Chunk[], scheme: string): number {
  const text = line[0] as string;
  const start = scheme === "www." ? 0 : scheme.length;
  const first = String.fromCodePoint(text.codePointAt(start) ?? 32);
  if (SPACE.test(first) || PUNCTUATION.test(first)) return 0;
  const [domain] = /^(?:\w(?:\\?[\w.-])*)?/.exec(text.slice(start))!;
  // check_domain() does not look at the last character of a block. The last two parts of a domain have no `_`.
  const isLast = line.at(-1) === null && !line.some((piece, i) => typeof piece === "string" && /[^\t-\r ]/.test(i > 0 ? piece : piece.slice(start + domain.length)));
  const parts = (isLast ? domain.slice(0, -1) : domain).split(".");
  if ((scheme === "www." && parts.length < 2) || (parts.length < 12 && parts.slice(-2).join().includes("_"))) return 0;
  const [address] = /^[^\t-\r <]*/.exec(text)!;
  // Signs at the end are no part of it, and neither is a `)` that is one too many: autolink_delim().
  let end = address.length;
  for (let extra = address.split(")").length - address.split("(").length; ; end--) {
    const sign = address[end - 1];
    if (sign === ")" ? extra-- <= 0 : !`?!.,:*_~'";`.includes(sign)) return end;
    if (sign !== ";") continue;
    let name = end - 2;
    while (/[A-Za-z]/.test(address[name])) name--;
    if (name < end - 2 && address[name] === "&") end = name + 1;
  }
}

export const addresses: ReturnType<typeof gfm> = {
  text: Object.fromEntries([..."HhFfw"].map(sign => [sign.charCodeAt(0), web])),
  disable: { null: ["protocolAutolink", "wwwAutolink", "emailAutolink"] },
};

export const addressLinks: FromMarkdown = {
  enter: {
    [ADDRESS](token) {
      const text = this.sliceSerialize(token);
      // In a table a `\|` is a `|` before anything else is read.
      const value = this.data.inTable ? text.replaceAll("\\|", "|") : text;
      this.enter({ type: "link", title: null, url: value.startsWith("www") ? `http://${value}` : value, children: [] }, token);
      this.enter({ type: "text", value }, token);
      this.exit(token);
      this.exit(token);
    },
  },
};

/** Makes links of the addresses of mail in all text that is not in a link: postprocess(). */
export function linkMail(node: Nodes, source: string): void {
  if (!("children" in node) || node.type === "link" || node.type === "linkReference") return;
  for (const child of node.children) linkMail(child, source);
  node.children = (node.children as Nodes[]).flatMap(child => (child.type === "text" && child.value.includes("@") ? withMail(child, source) : [child])) as typeof node.children;
}

/** The parts of a text, with links for the addresses of mail. */
function withMail(text: Text, source: string): PhrasingContent[] {
  const found = mailIn(text.value);
  if (found.length === 0) return [text];
  const places = placesOf(text, source);
  const cut = (from: number, to: number): Text[] =>
    from < to ? [{ type: "text", value: text.value.slice(from, to), position: { start: places[from].start, end: places[to - 1].end } }] : [];
  const parts = found.flatMap(({ from, to, hasScheme }, i): PhrasingContent[] => {
    const [address] = cut(from, to);
    const url = hasScheme ? address.value : `mailto:${address.value}`;
    return [...cut(found[i - 1]?.to ?? 0, from), { type: "link", title: null, url, children: [address], position: address.position }];
  });
  return [...parts, ...cut(found.at(-1)!.to, text.value.length)];
}

/** Where the addresses of mail are in a text, with `mailto:` or `xmpp:` if it says so: postprocess_text(). */
export function mailIn(text: string): { from: number; to: number; hasScheme: boolean }[] {
  const found: ReturnType<typeof mailIn> = [];
  const names = /(?:(?<![A-Za-z\d])(?:mailto|xmpp):|[\w.+-])+/g;
  // In `mailto:a@b.c@d` the address is `b.c@d`, but a scheme and a period before it still count.
  let [next, before, after] = [-1, "", ""];
  for (let name; (name = names.exec(text)); ) {
    const at = names.lastIndex;
    if (text[at] !== "@") continue;
    if (at !== next) before = after = "";
    before += name[0];
    const domain = before.includes("xmpp:") ? /(?:[\w/-]|\.(?=[A-Za-z\d]))*/y : /(?:[\w-]|\.(?=[A-Za-z\d]))*/y;
    domain.lastIndex = at + 1;
    const [host] = domain.exec(text)!;
    after += host;
    const end = (names.lastIndex = domain.lastIndex);
    if (text[end] === "@") [next, names.lastIndex] = [end, at + 1];
    else if (after.includes(".") && /[A-Za-z]/.test(host.slice(-1))) found.push({ from: name.index, to: end, hasScheme: before.includes(":") });
  }
  return found;
}

/** The place in the source of each character of a text. Escapes and references are longer there, and `>` and spaces at the start of a line are only there. */
function placesOf({ value, position }: Text, source: string): Position[] {
  const places: Position[] = [];
  let { start } = position!;
  // For mdast-util-gfm-task-list-item a line end after `[ ]` is one more column.
  if (start.column > 1 && source[start.offset! - 1] === "\n") start = { ...start, line: start.line + 1, column: 1 };
  for (const [part] of source.slice(start.offset, position!.end.offset).matchAll(/\\[!-/:-@[-`{-~]|&#?\w+;|[^]/g)) {
    const offset = start.offset! + part.length;
    const end = part === "\n" ? { line: start.line + 1, column: 1, offset } : { line: start.line, column: start.column + part.length, offset };
    const read = part.length === 1 ? part : part[0] === "\\" ? part[1] : (fromMarkdown(part).children[0] as Paragraph).children.map(child => (child as Text).value).join("");
    if (value.startsWith(read, places.length)) for (let i = 0; i < read.length; i++) places.push({ start, end });
    start = end;
  }
  return places;
}

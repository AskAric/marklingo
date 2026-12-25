// Bare addresses as GitHub finds them: extensions/autolink.c of cmark-gfm. micromark has other rules for where one ends, and
// mdast-util-gfm looks for more of them in the finished tree. This is in place of both, because with them:
//
// - `https://e.com/a_(Inc.)` and `https://e.com/a[1],b` end too early, and so link to another page.
// - `[https://e.com/a]` is a link. On GitHub no web address is one after a `[` that is still open.
// - `mailto:a@e.com` is a link without its `mailto:`, and `[a@e.com]` and `x/a@e.com` are links without a position.
//
// What looks odd here is so on GitHub: `ftp://` counts, `www. ` links to `http://www`, and mail is found after a `[` too.
import type { Link, Nodes, Paragraph, PhrasingContent, Text } from "mdast";
import { fromMarkdown, type Extension as FromMarkdown } from "mdast-util-from-markdown";
import type { Construct, Event, Extension, TokenizeContext } from "micromark-util-types";
import { PUNCTUATION, SPACE } from "./emphasis.ts";
import type { Tables } from "./tables.ts";
import { take } from "./take.ts";

type Position = NonNullable<Text["position"]>;
type Chunk = ReturnType<TokenizeContext["sliceStream"]>[number];

/** Finds `https://`, `http://`, `ftp://` and `www.`: url_match() and www_match(). */
function webAddress(): Construct {
  /** A `[` or `![` that was open the last time, and where it is in the events. Looking for it anew each time would take very long. */
  let [bracket, at]: [Event | undefined, number] = [undefined, 0];
  const isInBrackets = (events: Event[]) => {
    if (bracket && events[at] === bracket && !bracket[1]._balanced) return true;
    // Where an address was found, no bracket was open.
    at = events.findLastIndex(([, { type, _balanced }]) => type === "address" || ((type === "labelLink" || type === "labelImage") && !_balanced));
    bracket = events[at]?.[1].type === "address" ? undefined : events[at];
    return bracket !== undefined;
  };
  return {
    tokenize(effects, ok, nok) {
      return code => {
        const start = this.now();
        const [scheme] = /^(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|[Ff][Tt][Pp]:\/\/|www\.)/.exec(this.sliceSerialize({ start, end: { ...start, _bufferIndex: start._bufferIndex + 8 } })) ?? [];
        const before = (this.previous ?? 0) > 0 ? String.fromCharCode(this.previous!) : " ";
        if (!scheme || (scheme === "www." ? /[^ *_~(]/ : /[A-Za-z]/).test(before)) return nok(code);
        const line = lineFrom(this);
        return startsAddress(line, scheme) && !isInBrackets(this.events) ? take(effects, ["address", sizeOf(line[0] as string)], ok)(code) : nok(code);
      };
    },
  };
}

/** Whether a line starts with an address. The line is in pieces, and `null` is after the last one of a block. */
function startsAddress(line: Chunk[], scheme: string): boolean {
  const text = line[0] as string;
  const start = scheme === "www." ? 0 : scheme.length;
  const first = String.fromCodePoint(text.codePointAt(start) ?? 32);
  if (SPACE.test(first) || PUNCTUATION.test(first)) return false;
  const [domain] = /^(?:\w(?:\\?[\w.-])*)?/.exec(text.slice(start))!;
  // In the pieces, a tab is no sign but a number. check_domain() does not look at the last character of a block. The last two parts of a domain have no `_`.
  const isLast = line.at(-1) === null && !line.some((piece, i) => typeof piece === "string" && /[^ ]/.test(i > 0 ? piece : piece.slice(start + domain.length)));
  const parts = (isLast ? domain.slice(0, -1) : domain).split(".");
  return (scheme !== "www." || parts.length > 1) && (parts.length > 11 || !parts.slice(-2).join().includes("_"));
}

/** The length of the address at the start of a text. Signs at its end are no part of it, and neither is a `)` that is one too many: autolink_delim(). */
function sizeOf(text: string): number {
  const [address] = /^[^ <]*/.exec(text)!;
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

/** `<a!b@e.com>`: micromark does not take the `!` for a part of the address, and CommonMark does. In a table it can have a `\|`. */
const mail = ({ textIn }: Tables): Construct => ({
  tokenize(effects, ok, nok) {
    const [, address = ""] = /^<([^ <>]+)>/.exec(lineFrom(this)[0] as string) ?? [];
    return MAIL.test(textIn(address, this.now().line)) ? take(effects, ["autolink", [["autolinkMarker", 1], ["autolinkEmail", address.length], ["autolinkMarker", 1]]], ok) : nok;
  },
});
const MAIL = /^[\w.!#$%&'*+/=?^`{|}~-]+@[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?(?:\.[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?)*$/i;

/** What is left of the line, or of the cell of a table. */
function lineFrom(context: TokenizeContext): Chunk[] {
  const start = context.now();
  return context.sliceStream({ start, end: { ...start, _index: Infinity, _bufferIndex: 0 } });
}

export function addresses(rules: Tables): Extension {
  const web = webAddress();
  return {
    text: { ...Object.fromEntries([..."HhFfw"].map(sign => [sign.charCodeAt(0), web])), ["<".charCodeAt(0)]: mail(rules) },
  };
}

/** What an escape or a reference such as `&amp;` stands for. */
const meaning = (part: string) => ((fromMarkdown(part).children[0] as Paragraph).children[0] as Text).value;

/** `&amp;` and the like in `<https://e.com/?a&amp;b>`, which micromark leaves as they are. */
const decoded = (text: string) => text.replaceAll(/&#?\w+;/g, meaning);

export const addressLinks = ({ textIn }: Tables): FromMarkdown => ({
  enter: {
    address(token) {
      const value = textIn(this.sliceSerialize(token), token.start.line);
      this.enter({ type: "link", title: null, url: value.startsWith("www") ? `http://${value}` : value, children: [] }, token);
      this.enter({ type: "text", value }, token);
      this.exit(token);
      this.exit(token);
    },
  },
  exit: {
    autolink(token) {
      const link = this.stack.at(-1) as Link;
      const text = link.children[0] as Text;
      [text.value, link.url] = [text.value, link.url].map(part => decoded(textIn(part, token.start.line)));
      this.exit(token);
    },
  },
});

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
  for (const [part] of source.slice(start.offset, position!.end.offset).matchAll(/\\[!-/:-@[-`{-~]|&#?\w+;|[^]/g)) {
    const offset = start.offset! + part.length;
    const end = part === "\n" ? { line: start.line + 1, column: 1, offset } : { line: start.line, column: start.column + part.length, offset };
    const read = part.length === 1 ? part : meaning(part);
    if (value.startsWith(read, places.length)) for (let i = 0; i < read.length; i++) places.push({ start, end });
    start = end;
  }
  return places;
}

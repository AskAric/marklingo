import type { AdfNode } from "../adf/adf.ts";
import { hrefOf } from "../adf/adf.ts";
import { splitSpace } from "../util/spaces.ts";

/** Formatting wiki markup spells with a delimiter, outermost first. */
export const DELIMITERS = { strong: "*", em: "_", strike: "-", underline: "+", sub: "~", sup: "^" } as const;
export type Format = keyof typeof DELIMITERS;
/** Whether a format counts on symbols too: 10^-3^ is not 10-^3^. */
export const isLevel = (format: Format) => format === "sub" || format === "sup";

/** A run of one line that looks the same throughout. */
export type Span = { kind: "text" | "code"; text: string; formats: Format[]; href?: string };

export function toLines(content: AdfNode[], inCell = false): Span[][] {
  const lines: Span[][] = [[]];
  for (const node of content) {
    if (node.type === "hardBreak") lines.push([]);
    else lines.at(-1)!.push(toSpan(node));
  }
  return lines.map(line => merge(byLink(merge(line)).flatMap(group => cut(group, inCell)).flatMap(freeSpaces)));
}

/** Every sign that a link cannot hold cuts it in two, and each part repeats the address. With thousands of them, no comment could hold the result. */
const MAX_CUTS = 50;

function cut(group: Span[], inCell: boolean): Span[] {
  const spans = group.flatMap(span => freeSymbols(span, inCell));
  if (group[0]?.href !== undefined && spans.filter(span => span.href === undefined).length > MAX_CUTS) throw new Error(`A link in wiki markup has up to ${MAX_CUTS} signs next to it`);
  return spans;
}

function toSpan(node: AdfNode): Span {
  const types = (node.marks ?? []).map(mark => (mark.type === "subsup" ? String(mark.attrs?.type) : mark.type));
  const unknown = node.type === "text" ? types.find(type => !Object.hasOwn(DELIMITERS, type) && type !== "link" && type !== "code") : node.type;
  if (unknown) throw new Error(`No wiki markup for ${unknown}`);
  const href = hrefOf(node);
  // Wiki markup has no code in links, and gives code no other formatting.
  const code = types.includes("code") && href === undefined;
  return { kind: code ? "code" : "text", text: node.text!, formats: code ? [] : (Object.keys(DELIMITERS) as Format[]).filter(format => types.includes(format)), href };
}

/** In code, Jira drops a backslash before these, and at the end. Backslashes in a row are looked at once, not each on its own. */
const LOST = /((?<!\\)\\+(?!\\)(?=[!#%()*+\-?@[\]^_{|}~]|\s*$))/;
const LOST_IN_CELL = /((?<!\\)\\+(?!\\)(?=[!#%()*+\-?@[\]^_{|}~]|\s*$)|\|)/;

/** What code or the text of a link cannot hold stands next to it, as plain text. */
function freeSymbols(span: Span, inCell: boolean): Span[] {
  if (span.kind === "text" && span.href === undefined) return [span];
  const symbols = span.kind === "text" ? /([[\]|]+)/ : inCell ? LOST_IN_CELL : LOST;
  return span.text.split(symbols).map((text, i): Span => (i % 2 ? { kind: "text", text, formats: span.formats.filter(isLevel) } : { ...span, text })).filter(part => part.text);
}

/** Jira does not show spaces at the edge of code, so they stand next to it. */
function freeSpaces(span: Span): Span[] {
  if (span.kind !== "code") return [span];
  const [lead, code, tail] = splitSpace(span.text);
  const space = (text: string): Span => ({ kind: "text", text, formats: [] });
  return [space(lead), { ...span, text: code }, space(tail)].filter(part => part.text);
}

export const textOf = (spans: Span[]) => spans.map(span => span.text).join("");

/** Neighbouring spans that belong to the same link, or to none. */
export function byLink(spans: Span[]): Span[][] {
  const groups: Span[][] = [];
  for (const span of spans) {
    if (groups.length > 0 && groups.at(-1)![0].href === span.href) groups.at(-1)!.push(span);
    else groups.push([span]);
  }
  return groups;
}

export function merge(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const span of spans) {
    const last = out.at(-1);
    if (last && last.kind === span.kind && last.href === span.href && last.formats.join() === span.formats.join()) {
      out[out.length - 1] = { ...last, text: last.text + span.text };
    } else if (span.text) out.push(span);
  }
  return out;
}

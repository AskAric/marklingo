// Bare addresses in a text from Jira. GFM renderers make a link of them, however they are escaped.
import type { Link, Paragraph, Text } from "mdast";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { mailIn } from "./addresses.ts";

const findAddresses = gfmFromMarkdown().flatMap(extension => extension.transforms ?? []);

/** What an address in wiki markup consists of. In GFM, it is all up to the next space. */
const JIRA_ADDRESS = /^[\w?!~^/\\#$%&'()*+,\-.:;<=@]*/;

export type Piece = { value: string; href?: string };

/** Cuts a text at the addresses in it, and ends them as Jira does. What is left next to one is searched again, as a renderer will do. */
export function cutAtAddresses(text: string): Piece[] {
  const out: Piece[] = [];
  const open: Piece[] = [{ value: text }];
  while (open.length > 0) {
    const piece = open.pop()!;
    const pieces = piece.href === undefined ? (asMdast(piece.value) ?? asGitHub(piece.value)) : undefined;
    if (pieces) open.push(...pieces.reverse());
    else out.push(piece);
  }
  return out;
}

/** What mdast finds in a finished tree, where nobody can see any more that something was escaped. */
function asMdast(text: string): Piece[] | undefined {
  const line: Paragraph = { type: "paragraph", children: [{ type: "text", value: text }] };
  for (const find of findAddresses) find({ type: "root", children: [line] });
  if (line.children.every(child => child.type === "text")) return undefined;
  return line.children.flatMap((child): Piece[] => {
    if (child.type === "text") return [{ value: child.value }];
    const { url: href, children } = child as Link;
    const { value } = children[0] as Text;
    const [address] = JIRA_ADDRESS.exec(value)!;
    return address === value ? [{ value, href }] : [{ value: address }, { value: value.slice(address.length) }];
  });
}

/** What GitHub finds as late as that: only mail, but in more places. */
function asGitHub(text: string): Piece[] | undefined {
  const [found] = mailIn(text);
  if (!found) return undefined;
  // The link is only on the address itself, without a scheme before it or a path after it.
  const [address] = /[^:/]+@[^/]+/.exec(text.slice(found.from, found.to))!;
  const from = text.indexOf(address, found.from);
  return [{ value: text.slice(0, from) }, { value: address, href: `mailto:${address}` }, { value: text.slice(from + address.length) }].filter(({ value }) => value);
}

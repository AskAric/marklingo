// Leaves what Jira cannot show as the Markdown it is, and as little as possible of it.
import type { Definition, Nodes, PhrasingContent, Root } from "mdast";
import { holdsBlocks } from "../gfm/resolve.ts";
import type { Source, Text } from "../gfm/source.ts";
import { everything, replace, rootOf } from "../gfm/tree.ts";
import type { Checker, Reading } from "../validator/checker.ts";
import { alone, culprits } from "./culprits.ts";
import type { Culprit } from "./culprits.ts";

/** A node that is left as its Markdown, and what is wrong in it. */
export type Left = { node: Nodes; why: Culprit };
/** What one block of the document has become. */
type Part = { blocks: Nodes[]; left: Left[] };
/** The document that can be shown, and what is only text in it. There is no `reading` if nothing helped. */
type Repaired<Output> = { root: Root; reading: Reading<Output> | undefined; left: Left[] };

/** Repairs every block on its own, so what is right in one place stays as it is. */
export function repair<Output>(source: Source, checker: Checker<Output>): Repaired<Output> {
  const { children } = source.root;
  const shown = new Definitions(source);
  const parts = children.map((block): Part => (checker.holds(alone(block)) ? { blocks: [block], left: [] } : repairBlock(block, source, checker, shown)));
  const upTo = (end: number) => rootOf(parts.slice(0, end).flatMap(part => part.blocks.map(block => replace(block, shown.needed))));
  let root = upTo(parts.length);
  let reading = checker.rightly(root);
  // Blocks that are right on their own may still not be next to each other. No text is known where it is so.
  const tried = new Set<number>();
  while (!reading) {
    const at = firstWrong(parts.length, end => checker.holds(upTo(end)));
    if (tried.has(at)) break;
    tried.add(at);
    const block = children[at];
    const why = parts[at].left[0]?.why ?? { node: block, inside: [] };
    parts[at] = { blocks: asCode(source.visible(block), checker, block.position), left: [{ node: block, why }] };
    root = upTo(parts.length);
    reading = checker.rightly(root);
  }
  const definitions = [...shown.needed.keys()].map((node): Left => ({ node, why: { node, inside: [] } }));
  return { root, reading, left: [...parts.flatMap(part => part.left), ...definitions] };
}

/** The first of `count` blocks that is wrong after the ones before it, if they are not right together. */
function firstWrong(count: number, holds: (end: number) => boolean): number {
  let [from, to] = [0, count];
  while (to - from > 1) {
    const middle = (from + to) >> 1;
    if (holds(middle)) from = middle;
    else to = middle;
  }
  return from;
}

function repairBlock<Output>(block: Nodes, source: Text, checker: Checker<Output>, definitions: Definitions): Part {
  const asWhole = (why: Culprit): Part => ({ blocks: asCode(source.visible(block), checker, block.position), left: [{ node: block, why }] });
  /** What was replaced, by the text that stands there now. */
  const replaced = new Map<Nodes, Left>();
  let current = block;
  let first: Culprit | undefined;
  // One change can show what else is wrong. This ends after a few rounds, except for nonsense.
  for (let round = 0; round < 20; round++) {
    if (checker.holds(alone(current))) return { blocks: [current], left: everything(current).flatMap(node => replaced.get(node) ?? []) };
    const replacements = new Map<Nodes, Nodes>();
    for (const culprit of culprits(current, checker.holds)) {
      // What cannot even be shown as text here takes what is around it along.
      const around = [culprit.node, ...culprit.inside];
      const tried = around.findLastIndex(one => replaced.has(one));
      const why = replaced.get(around[tried])?.why ?? culprit;
      first ??= why;
      const at = around.findIndex((one, i) => i > tried && canBeText(one));
      if (at < 0) return asWhole(why);
      if (replacements.has(around[at])) continue;
      const text = asText(around[at], source, around[at + 1]);
      definitions.need(around[at]);
      replaced.set(text, { node: around[at], why });
      replacements.set(around[at], text);
    }
    current = replace(current, replacements);
  }
  return asWhole(first ?? { node: block, inside: [] });
}

/** Parts of a list or table cannot stand without it, and the Markdown of what was put together here is not known. */
const canBeText = (node: Nodes) => node.position !== undefined && node.type !== "text" && node.type !== "listItem" && node.type !== "tableRow" && node.type !== "tableCell";

/** The Markdown of a node as text. */
function asText(node: Nodes, source: Text, parent?: Nodes): Nodes {
  const { position } = node;
  const lines = source.visible(node).split("\n").map(line => line.trimEnd().replaceAll("\t", "    ").replaceAll(/^ +| {2,}/g, spaces => "\u00a0".repeat(spaces.length)));
  if (parent && !holdsBlocks(parent)) return { type: "text", value: lines.join("\n"), position };
  const children = lines.flatMap((value, i): PhrasingContent[] => [...(i > 0 ? [{ type: "break" as const }] : []), ...(value ? [{ type: "text" as const, value }] : [])]);
  return { type: "paragraph", children, position };
}

/** Code blocks that show `source`: one, or more if there is no spelling for all of it at once. */
export function asCode<Output>(source: string, checker: Checker<Output>, position?: Nodes["position"]): Nodes[] {
  const code: Nodes = { type: "code", value: source, ...(position && { position }) };
  if (checker.holds(alone(code))) return [code];
  const by = source.includes("\n") ? "\n" : "";
  const pieces = by ? source.split(by) : [...source];
  if (pieces.length < 2) return [code];
  const half = pieces.length >> 1;
  return [pieces.slice(0, half), pieces.slice(half)].map(some => some.join(by)).filter(some => some.trim()).flatMap(some => asCode(some, checker, position));
}

/** Definitions that have to be shown, because what uses them is now text that does not say the address. */
class Definitions {
  readonly needed = new Map<Nodes, Nodes>();
  readonly #source: Text;
  readonly #byUrl = new Map<string, Definition>();

  constructor(source: Source) {
    this.#source = source;
    for (const node of everything(source.root)) if (node.type === "definition" && !this.#byUrl.has(node.url)) this.#byUrl.set(node.url, node);
  }

  /** Looks for them in a node that is left as its Markdown. */
  need(left: Nodes) {
    const text = this.#source.visible(left);
    for (const node of everything(left)) {
      if ((node.type !== "link" && node.type !== "image") || text.includes(node.url)) continue;
      const definition = this.#byUrl.get(node.url);
      if (definition && !this.needed.has(definition)) this.needed.set(definition, asText(definition, this.#source));
    }
  }
}

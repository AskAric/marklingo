// Leaves what Jira cannot show as the Markdown it is, and as little as possible of it.
import type { Definition, Nodes, PhrasingContent, Root } from "mdast";
import { holdsBlocks } from "../gfm/resolve.ts";
import type { Source, Text } from "../gfm/source.ts";
import { everything, rootOf } from "../gfm/tree.ts";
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
  const texts = new Texts(source);
  const parts: Part[] = [];
  // What is left as text can need a definition from any block, and as text that can be wrong where it stands.
  for (let known = -1; known < texts.definitions.size; ) {
    known = texts.definitions.size;
    for (const [i, block] of children.entries()) {
      const current = replace(block, texts.definitions);
      if (!parts[i] || current !== block) parts[i] = repairBlock(current, source, checker, texts);
    }
  }
  const together = (from: number, to: number) => rootOf(parts.slice(from, to).flatMap(({ blocks }) => blocks));
  const holds = (from: number, to: number) => checker.holds(together(from, to));
  /** Blocks that are right on their own may still not be next to each other. First each half is made right, so a long document does not take long. */
  const settle = (from: number, to: number) => {
    if (to - from < 2 || holds(from, to)) return;
    const middle = (from + to) >> 1;
    settle(from, middle);
    settle(middle, to);
    for (let [at, last] = [from, -1]; !holds(from, to); last = at) {
      at = firstWrong(at, to, end => holds(from, end));
      if (at === last) return;
      const block = children[at];
      parts[at] = { blocks: asCode(source.visible(block), checker, block.position), left: [{ node: block, why: parts[at].left[0]?.why ?? { node: block, inside: [] } }] };
    }
  };
  settle(0, parts.length);
  const root = together(0, parts.length);
  return { root, reading: checker.rightly(root), left: parts.flatMap(({ left }) => left) };
}

/** The first block that is wrong after the ones before it, if those up to `to` are not right together, and those up to `from` are. */
function firstWrong(from: number, to: number, holds: (end: number) => boolean): number {
  while (to - from > 1) {
    const middle = (from + to) >> 1;
    if (holds(middle)) from = middle;
    else to = middle;
  }
  return from;
}

function repairBlock<Output>(block: Nodes, source: Text, checker: Checker<Output>, texts: Texts): Part {
  const asWhole = (why: Culprit): Part => {
    texts.need(block);
    return { blocks: asCode(source.visible(block), checker, block.position), left: [{ node: block, why }] };
  };
  let current = block;
  let first: Culprit | undefined;
  // One change can show what else is wrong. This ends after a few rounds, except for nonsense.
  for (let round = 0; round < 20; round++) {
    if (checker.holds(alone(current))) return { blocks: [current], left: everything(current).flatMap(node => texts.left.get(node) ?? []) };
    const replacements = new Map<Nodes, Nodes>();
    for (const culprit of culprits(current, checker.holds)) {
      // What cannot even be shown as text here takes what is around it along.
      const around = [culprit.node, ...culprit.inside];
      const tried = around.findLastIndex(one => texts.left.has(one));
      const why = texts.left.get(around[tried])?.why ?? culprit;
      first ??= why;
      const at = around.findIndex((one, i) => i > tried && canBeText(one));
      if (at < 0) return asWhole(why);
      if (!replacements.has(around[at])) replacements.set(around[at], texts.of(around[at], why, around[at + 1]));
    }
    current = replace(current, replacements);
  }
  return asWhole(first ?? { node: block, inside: [] });
}

/** The same tree with other nodes in place of some. A tree is never changed, only copied. */
function replace(node: Nodes, replacements: Map<Nodes, Nodes>): Nodes {
  const other = replacements.get(node);
  if (other) return other;
  if (!("children" in node)) return node;
  const children = node.children.map(child => replace(child, replacements));
  return children.some((child, i) => child !== node.children[i]) ? ({ ...node, children } as Nodes) : node;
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

/** The texts that stand in the place of what cannot be shown. */
class Texts {
  /** What each of them stands for. */
  readonly left = new Map<Nodes, Left>();
  /** The definitions that have to be shown, because what uses them is now text that does not say the address, and their texts. */
  readonly definitions = new Map<Nodes, Nodes>();
  readonly #source: Text;
  readonly #byUrl = new Map<string, Definition>();

  constructor(source: Source) {
    this.#source = source;
    for (const node of everything(source.root)) if (node.type === "definition" && !this.#byUrl.has(node.url)) this.#byUrl.set(node.url, node);
  }

  /** Makes a node text. */
  of(node: Nodes, why: Culprit, parent?: Nodes): Nodes {
    const text = asText(node, this.#source, parent);
    this.left.set(text, { node, why });
    this.need(node);
    return text;
  }

  /** Looks for the definitions of a node that is left as its Markdown. */
  need(left: Nodes) {
    const text = this.#source.visible(left);
    for (const node of everything(left)) {
      if ((node.type !== "link" && node.type !== "image") || text.includes(node.url)) continue;
      const definition = this.#byUrl.get(node.url);
      if (definition && !this.definitions.has(definition)) this.definitions.set(definition, this.of(definition, { node: definition, inside: [] }));
    }
  }
}

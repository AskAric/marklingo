import type { Definition, List, ListItem, Nodes, Parent, PhrasingContent, Root } from "mdast";
import { isComment } from "./html.ts";
import { everything } from "./tree.ts";

/** Formatting Markdown itself has no sign for. */
interface Formatted<Type extends string> extends Parent {
  type: Type;
  children: PhrasingContent[];
}
type Added = { underline: Formatted<"underline">; subscript: Formatted<"subscript">; superscript: Formatted<"superscript"> };
declare module "mdast" {
  interface PhrasingContentMap extends Added {}
  interface RootContentMap extends Added {}
}

/** What a pair of tags means. */
const TAGS = new Map<string, "strong" | "emphasis" | "delete" | "inlineCode" | keyof Added>([
  ["b", "strong"], ["strong", "strong"], ["i", "emphasis"], ["em", "emphasis"], ["s", "delete"], ["del", "delete"], ["strike", "delete"],
  ["u", "underline"], ["ins", "underline"], ["sub", "subscript"], ["sup", "superscript"], ["code", "inlineCode"], ["kbd", "inlineCode"], ["samp", "inlineCode"], ["tt", "inlineCode"],
]);
/** What holds blocks. A tag there is a block of its own, not part of a line. */
const HOLD_BLOCKS = new Set(["root", "blockquote", "listItem"]);
export const holdsBlocks = (node: Nodes) => HOLD_BLOCKS.has(node.type);

/**
 * Puts addresses defined elsewhere where they are used, reads pairs of simple tags such as <b> as the
 * formatting they are and, if asked to, puts lists cut in two by an unindented block back together.
 */
export function resolve(root: Root, { join = false } = {}): Root {
  const definitions = new Map<string, Definition>();
  for (const node of everything(root)) if (node.type === "definition" && !definitions.has(node.identifier)) definitions.set(node.identifier, node);
  return withChildren(root, (children, parent) => {
    if (!holdsBlocks(parent)) return pairTags(children);
    return join ? joinLists(children) : children;
  }, definitions) as Root;
}

function withChildren(node: Nodes, change: (children: Nodes[], parent: Nodes) => Nodes[], definitions: Map<string, Definition>): Nodes {
  if (node.type === "linkReference" || node.type === "imageReference") {
    const { type, identifier, label, referenceType, ...rest } = node;
    // The parser makes these only where there is a definition.
    const definition = definitions.get(identifier)!;
    return withChildren({ ...rest, type: type === "linkReference" ? "link" : "image", url: definition.url, title: definition.title } as Nodes, change, definitions);
  }
  if (!("children" in node)) return node;
  return { ...node, children: change(node.children.map(child => withChildren(child, change, definitions)), node) } as Nodes;
}

/** Makes a node of every two tags that belong together. Others stay HTML. */
function pairTags(nodes: Nodes[]): Nodes[] {
  const out: Nodes[] = [];
  const open: { tag: string; at: number }[] = [];
  /** How many of each are open, so that nothing is looked for that is not there. */
  const count = new Map<string, number>();
  for (const node of nodes) {
    const [, slash, name = ""] = (node.type === "html" && /^<(\/?)([a-z]+)\s*>$/i.exec(node.value)) || [];
    const tag = name.toLowerCase();
    const type = TAGS.get(tag);
    out.push(node);
    if (!type) continue;
    if (!slash) {
      open.push({ tag, at: out.length - 1 });
      count.set(tag, (count.get(tag) ?? 0) + 1);
      continue;
    }
    if (!count.get(tag)) continue;
    let last: { tag: string; at: number };
    do {
      last = open.pop()!;
      count.set(last.tag, count.get(last.tag)! - 1);
    } while (last.tag !== tag);
    const { at } = last;
    // Code can only hold text, and a line ending in it would be a space.
    const text = type === "inlineCode" ? lineIn(out, at + 1, out.length - 1) : undefined;
    if (type === "inlineCode" && text === undefined) continue;
    const position = out[at].position && node.position && { start: out[at].position.start, end: node.position.end };
    const content = text === undefined ? { type, children: out.slice(at + 1, -1) } : { type, value: text };
    out.length = at;
    out.push({ ...content, ...(position && { position }) } as Nodes);
  }
  return out;
}

/** The text there, if it is one line and nothing else. It looks from the end, where other tags in it are. */
function lineIn(nodes: Nodes[], from: number, to: number): string | undefined {
  const texts: string[] = [];
  for (let i = to - 1; i >= from; i--) {
    const node = nodes[i];
    if (node.type !== "text" || node.value.includes("\n")) return undefined;
    texts.push(node.value);
  }
  return texts.reverse().join("");
}

/** What can stand between two steps and belong to the first one. */
const BETWEEN = new Set(["paragraph", "code", "list"]);

/**
 * Text written by people and models often leaves a block after a step unindented:
 * "1. a", a code block, "2. b". Markdown reads two lists, the second one starting at 2.
 */
function joinLists(nodes: Nodes[]): Nodes[] {
  const out: Nodes[] = [];
  /** Where the numbered list is that the next one could go on counting, or -1. */
  let at = -1;
  for (const node of nodes) {
    const before = out[at] as List | undefined;
    if (node.type === "list" && node.ordered) {
      if (before && before.children.length + 1 === node.start) {
        append(before, out.splice(at + 1), node);
        continue;
      }
      // One that starts late cannot be shown, and must not take along what is after it.
      at = (node.start ?? 1) === 1 ? out.length : -1;
    } else if (!BETWEEN.has(node.type) && node.type !== "definition" && !(node.type === "html" && isComment(node.value))) at = -1;
    out.push(node);
  }
  return out;
}

/** Adds to `list` what stands between it and the `next` one, as part of its last step, and the steps of that one. `withChildren` has just made these nodes, so they can be changed. */
function append(list: List, between: Nodes[], next: List) {
  const last = list.children.pop()!;
  list.children.push({ ...last, children: [...last.children, ...(between as ListItem["children"])] });
  for (const item of next.children) list.children.push(item);
  if (list.position && next.position) list.position = { start: list.position.start, end: next.position.end };
}

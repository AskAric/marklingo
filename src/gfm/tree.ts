// Small helpers for Markdown trees. A tree is never changed, only copied with something else in it.
import type { Nodes, Root, RootContent } from "mdast";

export const rootOf = (children: Nodes[]): Root => ({ type: "root", children: children as RootContent[] });

/** A node and everything in it, in the order of the text. */
export function everything(node: Nodes, out: Nodes[] = []): Nodes[] {
  out.push(node);
  if ("children" in node) for (const child of node.children) everything(child, out);
  return out;
}

/** The same tree with other nodes in place of some. */
export function replace(node: Nodes, replacements: Map<Nodes, Nodes>): Nodes {
  const other = replacements.get(node);
  if (other) return other;
  if (!("children" in node)) return node;
  const children = node.children.map(child => replace(child, replacements));
  return children.some((child, i) => child !== node.children[i]) ? ({ ...node, children } as Nodes) : node;
}

// Small helpers for Markdown trees.
import type { Nodes, Root, RootContent } from "mdast";

export const rootOf = (children: Nodes[]): Root => ({ type: "root", children: children as RootContent[] });

/** A node and everything in it, in the order of the text. */
export function everything(node: Nodes, out: Nodes[] = []): Nodes[] {
  out.push(node);
  if ("children" in node) for (const child of node.children) everything(child, out);
  return out;
}

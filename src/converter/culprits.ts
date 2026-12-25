// Finds the smallest parts of a block that go wrong. Every part is tried where it stands, with nothing else around it.
import type { Nodes, Paragraph, Parents, PhrasingContent, Root, TableCell, TableRow } from "mdast";
import { rootOf } from "../gfm/tree.ts";
import type { Tolerance } from "../validator/meaning.ts";

/** A document with nothing in it but one node, and the nodes that one has to be in. */
type Place = (node: Nodes) => Root;
/** A node, and what it is in, from the inside out. */
export type Culprit = { node: Nodes; inside: Nodes[] };

export const alone: Place = node => rootOf([node]);

/** The node with nothing around it, and the simplest content in it. */
export function onItsOwn(node: Nodes): Root {
  const simple = "children" in node ? hollow(node) : node;
  return alone(IN_LINE.has(node.type) ? { type: "paragraph", children: [simple as PhrasingContent] } : simple);
}
const IN_LINE = new Set<Nodes["type"]>(["text", "break", "link", "image", "html", "inlineCode", "strong", "emphasis", "delete", "underline", "subscript", "superscript"]);

/** The smallest parts of `node` for which `holds` is false. */
export function culprits(node: Nodes, holds: (root: Root) => boolean, inside: Nodes[] = [], place = alone): Culprit[] {
  const self = { node, inside };
  if (!("children" in node) || node.children.length === 0 || !holds(place(hollow(node)))) return [self];
  const found = childrenOf(node, inside[0]).flatMap((child, i) => {
    const there: Place = other => place(only(node, i, other));
    return holds(there(child)) ? [] : culprits(child, holds, [node, ...inside], there);
  });
  return found.length > 0 ? found : [self];
}

/** The smallest parts of `node` that have one of the differences in `wanted`. `differences` has those of a document. */
export function differing(node: Nodes, wanted: Tolerance[], differences: (root: Root) => Tolerance[], inside: Nodes[] = [], place = alone): (Culprit & { difference: Tolerance })[] {
  const self = (difference: Tolerance) => ({ node, inside, difference });
  if (!("children" in node) || node.children.length === 0) return wanted.map(self);
  const own = differences(place(hollow(node)));
  // What is different in a node itself must not hide what is different in it.
  const clean = withoutDetails(node);
  const inner = childrenOf(node, inside[0]).flatMap((child, i) => {
    const there: Place = other => place(only(clean, i, other));
    const found = differences(there(child)).filter(one => wanted.includes(one));
    return found.length > 0 ? differing(child, found, differences, [node, ...inside], there) : [];
  });
  return [...wanted.filter(one => own.includes(one) || !inner.some(({ difference }) => difference === one)).map(self), ...inner];
}

const x: PhrasingContent = { type: "text", value: "x" };
const paragraph: Paragraph = { type: "paragraph", children: [x] };

/** The same node around the simplest content there is. */
function hollow(node: Nodes): Nodes {
  switch (node.type) {
    case "blockquote":
    case "listItem":
      return { ...node, children: [paragraph] };
    case "list":
      return { ...node, children: [{ type: "listItem", children: [paragraph] }] };
    case "table":
      return { ...node, children: [{ type: "tableRow", children: [{ type: "tableCell", children: [x] }] }] };
    case "tableRow":
      return { ...node, children: node.children.map(cell => ({ ...cell, children: [x] })) };
    default:
      return { ...node, children: [x] } as Nodes;
  }
}

/** What can be seen of a node. GFM leaves out the cells that the header does not have. */
function childrenOf(node: Parents, parent: Nodes | undefined): Nodes[] {
  return node.type === "tableRow" && parent?.type === "table" ? node.children.slice(0, parent.children[0].children.length) : node.children;
}

/**
 * The same node with only one of its children, here `child`. A cell keeps an empty one on each side, but not
 * the whole row, and a row gets a header of its own width: a table can have a thousand columns, all of them wrong.
 */
function only(node: Nodes, at: number, child: Nodes): Nodes {
  if (node.type === "tableRow") {
    const empty = (cell: TableCell): TableCell => ({ ...cell, children: [] });
    return { ...node, children: [...node.children.slice(Math.max(at - 1, 0), at).map(empty), child as TableCell, ...node.children.slice(at + 1, at + 2).map(empty)] };
  }
  if (node.type === "table" && at > 0) {
    const [header] = node.children;
    const { length } = (child as TableRow).children;
    return { ...node, children: [hollow({ ...header, children: header.children.slice(0, Math.max(length, 1)) }) as TableRow, child as TableRow] };
  }
  return { ...node, children: [child] } as Nodes;
}

/** The same node without what can be different in it apart from its content. */
function withoutDetails(node: Nodes): Nodes {
  if (node.type === "table") return { ...node, align: null };
  if (node.type === "link") return { ...node, title: null };
  return node;
}

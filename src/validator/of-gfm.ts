// What a Markdown tree means.
import type { Nodes, Root } from "mdast";
import { isComment, isLineBreak } from "../gfm/html.ts";
import type { Newline } from "../gfm/source.ts";
import { block, cellOf, code, expect, image, isLink, link, listItem, newLine, paragraph, quote, space, table, unknown } from "./blocks.ts";
import type { Meaning, Part } from "./blocks.ts";

/** All that a node has but its place. No parser here sets `data`. */
type Attributes<Node> = Record<Exclude<keyof Node, "type" | "position" | "data">, true>;
/** The nodes that have a meaning here. Fails to compile if something one of them has is not listed. What is not read below shows nothing. */
const KNOWN: { [Node in Nodes as Node["type"]]?: Attributes<Node> } = {
  paragraph: { children: true }, heading: { children: true, depth: true }, thematicBreak: {}, blockquote: { children: true },
  code: { value: true, lang: true, meta: true }, definition: { identifier: true, label: true, url: true, title: true },
  list: { children: true, ordered: true, start: true, spread: true }, listItem: { children: true, checked: true, spread: true },
  table: { children: true, align: true }, tableRow: { children: true }, tableCell: { children: true },
  text: { value: true }, inlineCode: { value: true }, html: { value: true }, break: {}, link: { children: true, url: true, title: true }, image: { url: true, alt: true, title: true },
  strong: { children: true }, emphasis: { children: true }, delete: { children: true }, underline: { children: true }, subscript: { children: true }, superscript: { children: true },
};

/** Throws at what would be passed over otherwise. */
function knownOnly(node: Nodes) {
  const known: Record<string, true | undefined> = { type: true, position: true, ...(KNOWN[node.type] ?? unknown(node)) };
  for (const [name, value] of Object.entries(node)) if (value != null && known[name] !== true) throw new Error(`Unknown attribute ${node.type}.${name}`);
}

/** `newline` is what a line ending inside a paragraph means. Expects `resolve` to have run. */
export function ofMarkdown(root: Root, newline: Newline): Meaning[] {
  return root.children.flatMap(node => blockOf(node, newline));
}

function blockOf(node: Nodes, newline: Newline): Meaning[] {
  knownOnly(node);
  switch (node.type) {
    case "paragraph":
      return paragraph(phrases(node.children, [], newline));
    case "heading":
      return block("h", phrases(node.children, [], newline), node.depth);
    case "code":
      return [code(node.value, node.lang ?? "")];
    case "definition":
      // It shows nothing itself. `resolve` has put the address where it is used.
      return [];
    case "thematicBreak":
      return [["rule"]];
    case "blockquote":
      return quote(node.children.flatMap(child => blockOf(child, newline)));
    case "list": {
      const items = node.children.map((item): Meaning => {
        expect(item.type, "listItem");
        knownOnly(item);
        return listItem(item.children.flatMap(child => blockOf(child, newline)), item.checked);
      });
      return [node.ordered ? ["ol", node.start ?? 1, ...items] : ["ul", ...items]];
    }
    case "table": {
      const width = node.children[0].children.length;
      return [table(node.children.map((row, i) => {
        expect(row.type, "tableRow");
        knownOnly(row);
        return row.children.flatMap((cell, j): Meaning[] => {
          expect(cell.type, "tableCell");
          knownOnly(cell);
          // GFM leaves out the cells that the header does not have.
          return j < width ? [cellOf(i === 0, paragraph(phrases(cell.children, [], newline)))] : [];
        });
      }), node.align ?? [])];
    }
    case "html":
      // A comment or line break alone shows nothing. All other HTML is unknown.
      phrases([node], [], newline);
      return [];
    default:
      return unknown(node);
  }
}

const MARKS = { strong: "strong", emphasis: "em", delete: "strike", underline: "underline", subscript: "sub", superscript: "sup" };
const isRaised = (mark: string) => mark === "sub" || mark === "sup";

function phrases(nodes: Nodes[], marks: string[], newline: Newline): Part[] {
  return nodes.flatMap((node): Part[] => {
    knownOnly(node);
    switch (node.type) {
      case "text": {
        const end = newline === "break" ? newLine : { ...space, marks };
        return node.value.split(/\r?\n/).flatMap((text, i) => (i === 0 ? [{ text, marks }] : [end, { text, marks }]));
      }
      case "inlineCode":
        return [{ text: node.value, marks: [...marks, "code"] }];
      case "break":
        return [newLine];
      case "strong":
      case "emphasis":
      case "delete":
      case "underline":
      case "subscript":
      case "superscript": {
        const mark = MARKS[node.type];
        // In another one, it is higher or lower still.
        return isRaised(mark) && marks.some(isRaised) ? unknown(node) : phrases(node.children, [...marks, mark], newline);
      }
      case "image":
        return marks.some(isLink) ? unknown(node) : [{ text: "", marks: [], image: image(node.url, node.alt ?? "", node.title ?? "") }];
      case "link":
        return phrases(node.children, [...marks, link(node.url), ...(node.title ? [`title:${node.title}`] : [])], newline);
      case "html":
        if (isComment(node.value)) return [];
        return isLineBreak(node.value) ? [newLine] : unknown(node);
      default:
        return unknown(node);
    }
  });
}

// What a Markdown tree means.
import type * as Md from "mdast";
import type { Nodes, Root } from "mdast";
import { isComment, isLineBreak } from "../gfm/html.ts";
import type { Newline } from "../gfm/source.ts";
import { block, cellOf, code, expect, image, isLink, link, listItem, newLine, paragraph, quote, shows, space, table, unknown } from "./blocks.ts";
import type { Line, Meaning, Part } from "./blocks.ts";

/** `newline` is what a line ending inside a paragraph means. Expects `resolve` to have run. */
export function ofMarkdown(root: Root, newline: Newline): Meaning[] {
  return root.children.flatMap(node => blockOf(node, newline));
}

function blockOf(node: Nodes, newline: Newline): Meaning[] {
  switch (node.type) {
    case "paragraph": {
      const { type, position, children, ...rest } = node;
      nothingElse(rest);
      return paragraph(phrases(children, [], newline));
    }
    case "heading": {
      const { type, position, children, depth, ...rest } = node;
      nothingElse(rest);
      return block("h", phrases(children, [], newline), depth);
    }
    case "code": {
      const { type, position, value, lang, meta, ...rest } = node;
      nothingElse(rest);
      return [code(value, lang ?? "")];
    }
    case "definition": {
      // It shows nothing itself. `resolve` has put the address where it is used.
      const { type, position, identifier, label, url, title, ...rest } = node;
      nothingElse(rest);
      return [];
    }
    case "thematicBreak": {
      const { type, position, ...rest } = node;
      nothingElse(rest);
      return [["rule"]];
    }
    case "blockquote": {
      const { type, position, children, ...rest } = node;
      nothingElse(rest);
      return quote(children.flatMap(child => blockOf(child, newline)));
    }
    case "list": {
      const { type, position, children, ordered, start, spread, ...rest } = node;
      nothingElse(rest);
      const items = children.map((item): Meaning => {
        const { type, position, children, checked, spread, ...rest } = item;
        nothingElse(rest);
        expect(type, "listItem");
        const blocks = children.flatMap(child => blockOf(child, newline));
        return checked == null ? listItem(blocks, "none") : listItem(task(checked, blocks), "checkbox");
      });
      return [ordered ? ["ol", start ?? 1, ...items] : ["ul", ...items]];
    }
    case "table": {
      const { type, position, children, align, ...rest } = node;
      nothingElse(rest);
      return [table(children.map((row, i) => {
        const { type, position, children, ...rest } = row;
        nothingElse(rest);
        expect(type, "tableRow");
        return children.flatMap((cell, j): Meaning[] => {
          const { type, position, children, ...rest } = cell;
          nothingElse(rest);
          expect(type, "tableCell");
          // GFM leaves out the cells that the header does not have.
          return j < node.children[0].children.length ? [cellOf(i === 0, paragraph(phrases(children, [], newline)))] : [];
        });
      }), align ?? [])];
    }
    case "html": {
      // A comment or line break alone shows nothing. All other HTML is unknown.
      phrases([node], [], newline);
      return [];
    }
    default:
      return unknown(node satisfies Md.PhrasingContent | Md.Definition | Md.FootnoteDefinition | Md.ListItem | Md.Root | Md.TableCell | Md.TableRow | Md.Yaml);
  }
}

function phrases(nodes: Nodes[], marks: string[], newline: Newline): Part[] {
  return nodes.flatMap((node): Part[] => {
    switch (node.type) {
      case "text": {
        const { type, position, value, ...rest } = node;
        nothingElse(rest);
        const end = newline === "break" ? newLine : { ...space, marks };
        return value.split(/\r?\n/).flatMap((text, i) => (i === 0 ? [{ text, marks }] : [end, { text, marks }]));
      }
      case "inlineCode": {
        const { type, position, value, ...rest } = node;
        nothingElse(rest);
        return [{ text: value.replaceAll("\n", " "), marks: [...marks, "code"] }];
      }
      case "break": {
        const { type, position, ...rest } = node;
        nothingElse(rest);
        return [newLine];
      }
      case "strong":
      case "emphasis":
      case "delete":
      case "underline": {
        const { type, position, children, ...rest } = node;
        nothingElse(rest);
        return phrases(children, [...marks, { strong: "strong", emphasis: "em", delete: "strike", underline: "underline" }[type]], newline);
      }
      case "subscript":
      case "superscript": {
        const { type, position, children, ...rest } = node;
        nothingElse(rest);
        if (marks.includes("sub") || marks.includes("sup")) return unknown(node); // It is higher or lower still.
        return phrases(children, [...marks, type === "subscript" ? "sub" : "sup"], newline);
      }
      case "image": {
        const { type, position, url, alt, title, ...rest } = node;
        nothingElse(rest);
        return marks.some(isLink) ? unknown(node) : [{ text: "", marks: [], image: image(url, alt ?? "", title ?? "") }];
      }
      case "link": {
        const { type, position, children, url, title, ...rest } = node;
        nothingElse(rest);
        return phrases(children, [...marks, link(url), ...(title ? [`title:${title}`] : [])], newline);
      }
      case "html": {
        const { type, position, value, ...rest } = node;
        nothingElse(rest);
        if (isComment(value)) return [];
        return isLineBreak(value) ? [newLine] : unknown(node);
      }
      default:
        return unknown(node satisfies Exclude<Md.RootContent, Md.Text | Md.InlineCode | Md.Break | Md.Strong | Md.Emphasis | Md.Delete | Md.Link | Md.Html | Md.Image | Md.RootContentMap["underline" | "subscript" | "superscript"]> | Md.Root);
    }
  });
}

/** The content of a task, with a sign for its checkbox in front of the text. */
function task(checked: boolean, blocks: Meaning[]): Meaning[] {
  const label: Part = { text: checked ? "☑" : "☐", marks: [] };
  const [head, ...rest] = blocks;
  if (head?.[0] !== "p") return [["p", { paragraphs: [[label]] }], ...blocks];
  const [first] = (head[1] as Line).paragraphs;
  return [["p", { paragraphs: [[label, space, ...first.slice(first.findIndex(shows))]] }], ...rest];
}

/** Fails to compile if a node has an attribute that was not taken out before. No parser here sets `data`. */
function nothingElse<Rest extends { data?: unknown }>(rest: Rest & Record<Exclude<keyof Rest, "data">, never>) {
  for (const [name, value] of Object.entries(rest)) if (value != null) throw new Error(`Unknown attribute ${name}`);
}

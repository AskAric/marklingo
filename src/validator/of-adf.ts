// What ADF means, as Atlassian's parser reads it from wiki markup.
import { TEXT_COLOR } from "../adf/adf.ts";
import type { AdfMark, AdfNode } from "../adf/adf.ts";
import { block, cellOf, code, expect, FORMATS, image, link, listItem, newLine, quote, table, unknown } from "./blocks.ts";
import type { Meaning, Part } from "./blocks.ts";

/** The attributes that say nothing as long as they have this value. */
const PLAIN: Record<string, unknown> = {
  localId: "", hideLineNumbers: false, isNumberColumnEnabled: false, layout: "default", __autoSize: false, colspan: 1, rowspan: 1, "mediaSingle.layout": "center",
  "media.id": "", "media.collection": "", "media.width": 200, "media.height": 183, "media.__external": false,
};

/** Only text may have marks, and nothing may have an attribute that is not known. */
function knownOnly(node: AdfNode | AdfMark, ...known: string[]) {
  if ("marks" in node && node.marks?.length && node.type !== "text") throw new Error(`Unknown mark on ${node.type}`);
  for (const [name, value] of Object.entries(node.attrs ?? {})) {
    if (value != null && !known.includes(name) && value !== (PLAIN[`${node.type}.${name}`] ?? PLAIN[name])) throw new Error(`Unknown attribute ${node.type}.${name}`);
  }
}

export function ofAdf(nodes: AdfNode[]): Meaning[] {
  return nodes.flatMap((node): Meaning[] => {
    const content = node.content ?? [];
    switch (node.type) {
      case "paragraph":
        knownOnly(node);
        return block("p", content.map(pieceOf));
      case "heading":
        knownOnly(node, "level");
        return block("h", content.map(pieceOf), Number(node.attrs?.level));
      case "codeBlock":
        knownOnly(node, "language");
        return [code(content.map(textOf).join(""), String(node.attrs?.language ?? ""))];
      case "rule":
        knownOnly(node);
        return [["rule"]];
      case "blockquote":
        knownOnly(node);
        return quote(ofAdf(content));
      case "bulletList":
        knownOnly(node);
        return [["ul", ...content.map(itemOf)]];
      case "orderedList":
        knownOnly(node, "order");
        return [["ol", Number(node.attrs?.order ?? 1), ...content.map(itemOf)]];
      case "table":
        knownOnly(node);
        return [table(content.map(rowOf), [])];
      case "mediaSingle":
        knownOnly(node);
        if (content.length !== 1) return unknown(node);
        return content.map(imageOf);
      default:
        return unknown(node);
    }
  });
}

function itemOf(node: AdfNode): Meaning {
  expect(node.type, "listItem");
  knownOnly(node);
  return listItem(ofAdf(node.content ?? []), "none");
}

function imageOf(node: AdfNode): Meaning {
  expect(node.type, "media");
  knownOnly(node, "type", "url", "alt");
  expect(String(node.attrs?.type), "external");
  return [...image(String(node.attrs?.url), String(node.attrs?.alt ?? "")), { unless: "imageLine", value: "own" }];
}

function rowOf(node: AdfNode): Meaning[] {
  expect(node.type, "tableRow");
  knownOnly(node);
  return (node.content ?? []).map((cell): Meaning => {
    expect(cell.type, "tableHeader", "tableCell");
    knownOnly(cell);
    return cellOf(cell.type === "tableHeader", ofAdf(cell.content ?? []));
  });
}

function textOf(node: AdfNode): string {
  expect(node.type, "text");
  knownOnly(node);
  if (node.marks?.length) throw new Error("Unknown mark in a code block");
  return node.text!;
}

function pieceOf(node: AdfNode): Part {
  if (node.type === "hardBreak") {
    knownOnly(node, "text");
    return newLine;
  }
  expect(node.type, "text");
  knownOnly(node);
  return {
    text: node.text!,
    marks: (node.marks ?? []).flatMap(mark => {
      if (mark.type === "textColor" && mark.attrs?.color === TEXT_COLOR) {
        knownOnly(mark, "color");
        return [];
      }
      if (mark.type === "link") {
        knownOnly(mark, "href");
        return link(String(mark.attrs?.href));
      }
      if (mark.type === "subsup") {
        knownOnly(mark, "type");
        expect(String(mark.attrs?.type), "sub", "sup");
        return String(mark.attrs?.type);
      }
      knownOnly(mark);
      if (mark.type !== "code" && !FORMATS.includes(mark.type)) throw new Error(`Unknown mark ${mark.type}`);
      return mark.type;
    }),
  };
}

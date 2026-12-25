// What ADF means, as Atlassian's parser reads it from wiki markup.
import { TEXT_COLOR } from "../adf/adf.ts";
import type { AdfMark, AdfNode } from "../adf/adf.ts";
import { block, cellOf, code, expect, image, link, listItem, newLine, quote, table, unknown } from "./blocks.ts";
import type { Meaning, Part } from "./blocks.ts";

/** The attributes that are read here. The one of a line break says that it is a line break. */
const READ: Record<string, string[]> = {
  heading: ["level"], codeBlock: ["language"], orderedList: ["order"], media: ["type", "url", "alt"], hardBreak: ["text"], link: ["href"], subsup: ["type"], textColor: ["color"],
  listItem: ["isDone"], // Only a task that comes from Jira has it. back.ts says so.
};
/** Other attributes, which say nothing as long as they have this value. */
const PLAIN: Record<string, unknown> = {
  localId: "", hideLineNumbers: false, isNumberColumnEnabled: false, layout: "default", __autoSize: false, colspan: 1, rowspan: 1, "mediaSingle.layout": "center",
  "media.id": "", "media.collection": "", "media.width": 200, "media.height": 183, "media.__external": false,
};
/** What holds nothing else. */
const LEAVES = new Set(["text", "hardBreak", "rule", "media"]);

/** Throws at what would be passed over otherwise. */
function knownOnly({ type, attrs = {}, ...rest }: AdfNode | AdfMark) {
  const { text, marks, content }: Partial<AdfNode> = rest;
  if ((type === "text") !== (text !== undefined)) throw new Error(`Text on ${type}, or none`);
  if (type !== "text" && marks?.length) throw new Error(`Unknown mark on ${type}`);
  if (LEAVES.has(type) && content?.length) throw new Error(`Something in ${type}`);
  for (const [name, value] of Object.entries(attrs)) {
    if (value != null && !READ[type]?.includes(name) && value !== (PLAIN[`${type}.${name}`] ?? PLAIN[name])) throw new Error(`Unknown attribute ${type}.${name}`);
  }
}

export function ofAdf(nodes: AdfNode[]): Meaning[] {
  return nodes.flatMap((node): Meaning[] => {
    knownOnly(node);
    const { type, attrs, content = [] } = node;
    switch (type) {
      case "paragraph":
        return block("p", content.map(pieceOf));
      case "heading":
        return block("h", content.map(pieceOf), Number(attrs?.level));
      case "codeBlock":
        return [code(content.map(textOf).join(""), String(attrs?.language ?? ""))];
      case "rule":
        return [["rule"]];
      case "blockquote":
        return quote(ofAdf(content));
      case "bulletList":
        return [["ul", ...content.map(itemOf)]];
      case "orderedList":
        return [["ol", Number(attrs?.order ?? 1), ...content.map(itemOf)]];
      case "table":
        return [table(content.map(rowOf), [])];
      case "mediaSingle":
        return content.length === 1 ? content.map(imageOf) : unknown(node);
      default:
        return unknown(node);
    }
  });
}

function itemOf(node: AdfNode): Meaning {
  expect(node.type, "listItem");
  knownOnly(node);
  return listItem(ofAdf(node.content ?? []), node.attrs?.isDone as boolean | undefined);
}

function imageOf(node: AdfNode): Meaning {
  knownOnly(node);
  // Nothing but `media` may have this attribute.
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
  expect(node.type, "text", "hardBreak");
  knownOnly(node);
  return node.type === "hardBreak" ? newLine : { text: node.text!, marks: (node.marks ?? []).flatMap(markOf) };
}

function markOf(mark: AdfMark): string[] {
  knownOnly(mark);
  const { type, attrs } = mark;
  switch (type) {
    case "strong":
    case "em":
    case "strike":
    case "underline":
    case "code":
      return [type];
    case "link":
      return [link(String(attrs?.href))];
    case "subsup":
      expect(String(attrs?.type), "sub", "sup");
      return [String(attrs?.type)];
    case "textColor":
      return attrs?.color === TEXT_COLOR ? [] : unknown(mark);
    default:
      return unknown(mark);
  }
}

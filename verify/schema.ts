// Documents by chance that keep to the JSON schema Atlassian publishes for ADF: every node, with all that it may have and may be in.
import { readFileSync } from "node:fs";
import type { AdfDocument, AdfMark } from "../src/adf/adf.ts";
import { mixed } from "./domains.ts";
import type { Domain } from "./domains.ts";

/** What the schema uses of JSON Schema. */
type Schema = {
  $ref?: string; anyOf?: Schema[]; allOf?: Schema[]; enum?: unknown[]; type?: string; minimum?: number; maximum?: number;
  items?: Schema | Schema[]; minItems?: number; maxItems?: number; properties?: Record<string, Schema>; required?: string[];
};
const { definitions } = JSON.parse(readFileSync(new URL("../node_modules/@atlaskit/adf-schema/dist/json-schema/v1/full.json", import.meta.url), "utf8")) as { definitions: Record<string, Schema> };

const TEXTS = ["a", "b ", " c", " ", "中", "，", "*", "_", "`", "```", "|", "\\", "[x]", "<b>", "&amp;", "#", "- ", "1. ", "\n", "https://e.com/t", "d@e.com", "→", "😀"];
const URLS = ["https://e.com/a", "https://e.com/b|c", "https://e.com/?d&amp;e", "mailto:f@e.com", "/browse/X-1", "javascript:g"];
/** What stands in an attribute of this name. The schema only says that it is a string, or not even that. */
const VALUES: Record<string, unknown[]> = {
  text: TEXTS, title: TEXTS, alt: TEXTS, url: URLS, href: URLS, data: [{ url: "https://e.com/h", name: "i" }, { url: "https://e.com/j" }], language: ["sql", "c++", ""], timestamp: ["1766534400000"],
  shortName: [":grinning:", ":check_mark:", ":red_star:", ":bufo:"], color: ["#ff0000", "#172b4d"], background: ["#ffffff"], colspan: [1, 2], rowspan: [1, 2],
};

/** `below` gives a number by chance that is smaller than its limit. */
type Below = (limit: number) => number;

/** Something that the schema allows, for an attribute or a node that is called `name`. */
function valid(schema: Schema, name: string, below: Below, depth = 0): any {
  const { anyOf, allOf, items, minItems = 0, properties, required = [], minimum = 0, maximum = 9 } = schema;
  const one = <T>(all: T[]) => all[below(all.length)];
  // The first one holds no blocks, so that is where a document ends that gets too deep.
  if (anyOf) return valid(depth > 9 ? anyOf[0] : one(anyOf), name, below, depth);
  if (allOf) return valid(allOf.map(resolved).reduce(both), name, below, depth);
  if (schema.$ref) return valid(resolved(schema), name, below, depth);
  if (schema.enum) return one(schema.enum);
  if (Array.isArray(items)) return items.slice(0, Math.max(minItems, below(items.length + 1))).map(item => valid(item, name, below, depth + 1));
  // Nothing has two marks of one kind.
  if (items && name === "marks") return ofEachKind(Array.from({ length: below(4) }, () => valid(items, "", below, depth + 1)));
  if (items) return Array.from({ length: Math.max(minItems, below(Math.min(schema.maxItems ?? 9, depth > 9 ? 1 : 4) + 1)) }, () => valid(items, name, below, depth + 1));
  if (properties) return Object.fromEntries(Object.entries(properties).filter(([name]) => required.includes(name) || below(3) === 0).map(([name, inner]) => [name, valid(inner, name, below, depth)]));
  if (VALUES[name]) return one(VALUES[name]);
  if (schema.type === "number") return minimum + below(maximum - minimum + 1);
  return schema.type === "string" ? "1" : schema.type === "boolean" ? below(2) === 0 : schema.type === "array" ? [] : {};
}

const ofEachKind = (marks: AdfMark[]) => [...new Map(marks.map(mark => [mark.type, mark])).values()];
const resolved = (schema: Schema): Schema => (schema.$ref ? definitions[schema.$ref.replace("#/definitions/", "")] : schema);
const both = (one: Schema, other: Schema): Schema => ({ ...one, properties: { ...one.properties, ...other.properties }, required: [...(one.required ?? []), ...(other.required ?? [])] });

const { at: numberAt } = mixed(Infinity, Array.from({ length: 2 ** 15 }, (_, i) => i), ([number]) => number);

/** The blocks of valid documents, as JSON. */
export const validAdf = (size: number): Domain<string> => ({
  size,
  at: index => {
    let next = index * 2 ** 12;
    return JSON.stringify((valid(definitions.doc_node, "", limit => numberAt(next++) % limit) as AdfDocument).content);
  },
});

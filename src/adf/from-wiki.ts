import type { Warning } from "../gfm/warnings.ts";
import { readWiki } from "../wiki/read.ts";
import { paragraph, text } from "./adf.ts";
import type { AdfDocument, AdfMark, AdfNode } from "./adf.ts";
import { accepts, check } from "./schema.ts";

/** Converts Jira wiki markup to ADF with Atlassian's official library, so it means what Jira shows. If that cannot read it, all of it comes as text, and `warnings` says so. */
export function wikiToAdf(wiki: string): { adf: AdfDocument; warnings: Warning[] } {
  if (typeof wiki !== "string") throw new TypeError(`The wiki markup has to be a string, not ${wiki === null ? "null" : typeof wiki}`);
  const source = wiki.replace(/\r\n?/g, "\n");
  try {
    const adf = document(readWiki(source).map(tidy));
    // Somebody can write ADF of any kind into wiki markup, and addresses that run a script.
    check(adf);
    return { adf, warnings: [] };
  } catch (error) {
    // Every line break is a new object, so whoever changes one changes nothing else.
    const lines = source.split("\n").flatMap((line, i) => [...(i ? [{ type: "hardBreak" }] : []), ...(line ? [text(line)] : [])]);
    return { adf: document([paragraph(lines)]), warnings: [{ kind: "unsupported", source, reason: `Atlassian's parser cannot read this: ${String(error)}` }] };
  }
}

const document = (content: AdfNode[]): AdfDocument => ({ type: "doc", version: 1, content });

type Tidied = { type: string; attrs?: Record<string, unknown>; marks?: AdfMark[]; content?: AdfNode[] };

/** The parser fills in every attribute an editor could want. Only those with a value matter, and the empty ones that ADF asks for. */
function tidy<T extends Tidied>(node: T): T {
  const { attrs = {}, marks, content, ...rest } = node;
  const given = Object.entries(attrs).filter(([key, value]) => value !== null && !key.startsWith("_"));
  const isNeeded = (key: string) => !accepts(node.type, Object.fromEntries(given.filter(([other]) => other !== key)));
  const set = given.filter(([key, value]) => value !== "" || isNeeded(key))
    // Wiki markup has this before the id of a person, ADF has the id alone.
    .map(([key, value]) => [key, key === "id" ? String(value).replace(/^accountid:/i, "") : value]);
  return {
    ...rest,
    ...((set.length > 0 || !accepts(node.type)) && { attrs: Object.fromEntries(set) }),
    ...(marks && { marks: marks.map(tidy) }),
    ...(content && { content: content.map(tidy) }),
  } as T;
}

import type { Warning } from "../gfm/warnings.ts";
import { readWiki } from "../wiki/read.ts";
import { hardBreak, paragraph, text } from "./adf.ts";
import type { AdfDocument, AdfNode } from "./adf.ts";

/** Reads Jira wiki markup with Atlassian's own parser, so it means what Jira shows. */
export function wikiToAdf(wiki: string): { adf: AdfDocument; warnings: Warning[] } {
  if (typeof wiki !== "string") throw new TypeError(`The wiki markup has to be a string, not ${wiki === null ? "null" : typeof wiki}`);
  const source = wiki.replace(/\r\n?/g, "\n");
  try {
    return { adf: { type: "doc", version: 1, content: readWiki(source).map(tidy) }, warnings: [] };
  } catch (error) {
    const lines = source.split("\n").flatMap((line, i) => [...(i ? [hardBreak] : []), ...(line ? [text(line)] : [])]);
    return { adf: { type: "doc", version: 1, content: [paragraph(lines)] }, warnings: [{ kind: "unsupported", source, reason: `Atlassian's parser cannot read this: ${String(error)}` }] };
  }
}

/** The parser fills in every attribute an editor could want; only those with a value matter. */
function tidy<T extends { attrs?: Record<string, unknown>; marks?: object[]; content?: AdfNode[] }>(node: T): T {
  const { attrs, marks, content, ...rest } = node;
  const set = Object.entries(attrs ?? {}).filter(([key, value]) => value !== null && value !== "" && !key.startsWith("_"));
  return {
    ...rest,
    ...(set.length > 0 && { attrs: Object.fromEntries(set) }),
    ...(marks && { marks: marks.map(tidy) }),
    ...(content && { content: content.map(tidy) }),
  } as T;
}

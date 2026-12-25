import { WikiMarkupTransformer } from "@atlaskit/editor-wikimarkup-transformer";
import type { AdfNode } from "../adf/adf.ts";

let shared: WikiMarkupTransformer | undefined;

/** Slow to make, so there is one, made when it is first needed. */
export const transformer = () => (shared ??= new WikiMarkupTransformer());

/** Reads wiki markup with Atlassian's official library, so it means what Jira shows. */
export function readWiki(wiki: string): AdfNode[] {
  return (transformer().parse(wiki).toJSON() as AdfNode).content!;
}

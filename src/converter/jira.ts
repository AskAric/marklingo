// The two formats Jira takes: how a Markdown tree is written in each, how the result is read back,
// and which differences the closest form there is may have.
import { paragraph } from "../adf/adf.ts";
import type { AdfDocument, AdfNode } from "../adf/adf.ts";
import { toAdf, withPlainCode } from "../adf/from-gfm.ts";
import { check } from "../adf/schema.ts";
import type { Target } from "../validator/checker.ts";
import { ofAdf, TOLERANCES } from "../validator/meaning.ts";
import { toWiki } from "../wiki/from-adf.ts";
import { readWiki } from "../wiki/read.ts";

/** Wiki markup, for REST v2. */
export const WIKI: Target<string> = {
  joinsLists: true,
  tolerated: new Set(TOLERANCES),
  write: (root, newline) => toWiki(toAdf(root, newline)),
  read: wiki => ofAdf(readWiki(wiki)),
};

/** Atlassian Document Format, for REST v3. */
export const ADF: Target<AdfDocument> = {
  joinsLists: false,
  // ADF can hold all the others, so losing one of them would be a mistake.
  tolerated: new Set(["alignment", "checkbox", "imageLine", "title", "codeFormat"]),
  write: (root, newline) => document(withPlainCode(toAdf(root, newline))),
  read: adf => {
    check(adf);
    return ofAdf(adf.content);
  },
};

/** The editor wants at least one block, also where there is nothing to show. */
const document = (content: AdfNode[]): AdfDocument => ({ type: "doc", version: 1, content: content.length > 0 ? content : [paragraph([])] });

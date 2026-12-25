import type { AdfDocument } from "./adf/adf.ts";
import { expectDocument } from "./adf/expect.ts";
import { wikiToAdf } from "./adf/from-wiki.ts";
import { convertBack } from "./converter/back.ts";
import { convert } from "./converter/convert.ts";
import { ADF, WIKI } from "./converter/jira.ts";
import { plain } from "./converter/report.ts";
import type { Difference } from "./converter/report.ts";
import type { Newline } from "./gfm/source.ts";
import type { Warning, WarningKind } from "./gfm/warnings.ts";

export type { AdfDocument, AdfMark, AdfNode } from "./adf/adf.ts";
export type { Difference, Newline, Warning, WarningKind };
export { wikiToAdf };

export type MarkdownOptions = {
  /** What a single newline inside a paragraph becomes. GFM documents use a space, GitHub comments a line break. Default "break". */
  newline?: Newline;
};

/** Converts GitHub Flavored Markdown to Jira wiki markup for REST v2, and checks the result by reading it back. `warnings` is empty only if Jira shows just what the Markdown means. */
export function markdownToWiki(markdown: string, { newline = "break" }: MarkdownOptions = {}): { wiki: string; warnings: Difference[] } {
  const { output, warnings } = plain(convert(markdown, WIKI, newline));
  return { wiki: output, warnings };
}

/** Converts Jira wiki markup, such as a comment read through REST v2, to GitHub Flavored Markdown, and checks the result by reading it back. */
export function wikiToMarkdown(wiki: string): { markdown: string; warnings: Warning[] } {
  const { adf, warnings } = wikiToAdf(wiki);
  const { markdown, warnings: more } = adfToMarkdown(adf);
  return { markdown, warnings: [...warnings, ...more] };
}

/** Converts GitHub Flavored Markdown to ADF for REST v3, and checks the result: it is valid, and read back. `warnings` is empty only if Jira shows just what the Markdown means. */
export function markdownToAdf(markdown: string, { newline = "break" }: MarkdownOptions = {}): { adf: AdfDocument; warnings: Difference[] } {
  const { output, warnings } = plain(convert(markdown, ADF, newline));
  // Nodes that look the same are one object in it. A copy has none twice, so whoever changes one changes nothing else.
  return { adf: JSON.parse(JSON.stringify(output)) as AdfDocument, warnings };
}

/** Converts ADF, such as a comment read through REST v3, to GitHub Flavored Markdown, and checks the result by reading it back. `warnings` has what Markdown cannot show; the text is kept. Throws a `TypeError` if it gets anything but an ADF document. */
export function adfToMarkdown(adf: AdfDocument): { markdown: string; warnings: Warning[] } {
  expectDocument(adf);
  return convertBack(adf);
}

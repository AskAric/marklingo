// Whether both conversions, to wiki markup and to ADF, keep their promise:
//   - Nothing reported: there is nothing to see in Jira that differs from what GFM means.
//   - `approximated`: something differs, and it is the closest form Jira has.
//   - `unsupported`: the part stands there as the Markdown it is, and everything around it as above.
//   - Everything reported is found at the line it says, and in the order of the text.
// Both ways to read a line end in a paragraph are tried. Whether something differs is what the second opinion says, not the comparison the library uses.
import type { Nodes, Root } from "mdast";
import { parseMarkdown } from "../src/gfm/parse.ts";
import type { AdfNode, Difference, Newline } from "../src/index.ts";
import { markdownToAdf, markdownToWiki } from "../src/index.ts";
import { readWiki } from "../src/wiki/read.ts";
import type { Check, Note } from "./check.ts";
import { orFalse } from "./comparison.ts";
import { codes, DOCUMENTS, documents, gaps, lines, MARKDOWN, NARROW, neighbours, sources, texts, WIDE } from "./domains.ts";
import { agree, identical, notesOfAdf, notesOfMarkdown } from "./second.ts";
import { keepsText, leaving, linksAreSafe, shows } from "./text.ts";

const up = (to: number) => Array.from({ length: to }, (_, i) => i + 1);

export const CONVERTING: Check[] = [
  { name: "examples", domain: () => ({ size: DOCUMENTS.length, at: (index: number) => DOCUMENTS[index] }) },
  ...up(4).map(n => ({ name: `${n} of ${MARKDOWN.length} pieces of Markdown`, full: n > 3, domain: () => sources(MARKDOWN, n) })),
  ...up(3).map(n => ({ name: `text of ${n} of ${WIDE.length} characters, everywhere`, full: n > 2, domain: () => texts(WIDE, n) })),
  ...[3, 4].map(n => ({ name: `text of ${n} of ${NARROW.length} characters, everywhere`, full: n > 3, domain: () => texts(NARROW, n) })),
  ...up(4).map(n => ({ name: `code blocks of ${n} symbols, everywhere`, full: n > 3, domain: () => codes(n) })),
  ...up(4).map(n => ({ name: `lines of ${n} words and formats, everywhere`, full: n > 3, domain: () => lines(n) })),
  ...up(5).map(n => ({ name: `documents of ${n} blocks`, full: n > 4, domain: () => documents(n) })),
  { name: "two blocks next to each other, indented in every way", domain: neighbours },
  { name: "what Jira lacks, two of it next to each other, everywhere", domain: gaps },
].map(check => ({ ...check, wrong }));

type Shown = { target: "wiki" | "ADF"; newline: Newline; shown: AdfNode[]; warnings: Difference[] };

function wrong(markdown: string, note: Note): string | undefined {
  const root = parseMarkdown(markdown);
  const both = (newline: Newline): string | undefined => {
    const { wiki, warnings: v2 } = markdownToWiki(markdown, { newline });
    const { adf, warnings: v3 } = markdownToAdf(markdown, { newline });
    return wrongIn(markdown, root, { target: "wiki", newline, shown: readWiki(wiki), warnings: v2 }, note) ?? wrongIn(markdown, root, { target: "ADF", newline, shown: adf.content, warnings: v3 }, note);
  };
  const found = both("break");
  if (found !== undefined || !hasLineEnd(root)) return found;
  const other = both("space");
  return other && `${other}, with a line end as a space`;
}

/** Whether it matters what a line end in a text becomes. */
const hasLineEnd = (node: Nodes): boolean => (node.type === "text" ? node.value.includes("\n") : "children" in node && node.children.some(hasLineEnd));

function wrongIn(markdown: string, root: Root, { target, newline, shown, warnings }: Shown, note: Note): string | undefined {
  const all = markdown.split("\n");
  for (const { line, source, reason } of warnings) {
    note(reason.replace(/^Jira/, target), source === markdown ? JSON.stringify(source) : `${JSON.stringify(source)} in ${JSON.stringify(markdown)}`);
    if (source === "" || !(all[line - 1] ?? "").includes(source.split("\n")[0])) return `${target}: ${JSON.stringify(source)} is not in line ${line}`;
  }
  if (warnings.some(({ line }, i) => i > 0 && line < warnings[i - 1].line)) return `${target} does not report in the order of the text`;
  const [unsupported, approximated] = (["unsupported", "approximated"] as const).map(kind => warnings.filter(one => one.kind === kind));
  const changed = unsupported.find(({ source }) => !shows(source, shown));
  if (changed) return `${target} does not show ${JSON.stringify(changed.source)} as it is`;

  const notes = notesOfAdf(shown, target === "ADF");
  const exact = notesOfAdf(shown, true);
  let agreed = false;
  let same = false;
  for (const meant of unsupported.length > 0 ? leaving(root, markdown, unsupported) : [root]) {
    // Only wiki markup cannot go on counting after a paragraph, or have code in a link.
    agreed ||= orFalse(() => agree(notesOfMarkdown(meant, newline, target === "wiki"), notes));
    same ||= orFalse(() => identical(notesOfMarkdown(meant, newline, false), exact));
    if (same) break;
  }
  if (!agreed && !same) return `${target} shows something else, apart from what it reports`;
  if (same && approximated.length > 0) return `${target} differs in nothing, but ${JSON.stringify(approximated[0].source)} is reported`;
  if (!same && approximated.length === 0) return `${target} differs in something that is not reported`;
  if (!linksAreSafe(shown)) return `${target} has an unsafe link`;
  return keepsText(root, shown) ? undefined : `${target} lost some text`;
}

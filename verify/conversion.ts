// Whether both conversions, to wiki markup and to ADF, keep their promise:
//   - Nothing reported: there is nothing to see in Jira that differs from what GFM means.
//   - `approximated`: something differs, and it is the closest form Jira has.
//   - `unsupported`: the part stands there as the Markdown it is, and everything around it as above.
//   - Everything reported is found at the line it says, and in the order of the text.
// Both ways to read a line end in a paragraph are tried. Whether something differs is what the second opinion says, not the comparison the library uses.
import type { Root } from "mdast";
import { parseMarkdown, plainLines } from "../src/gfm/parse.ts";
import type { AdfNode, Difference, Newline } from "../src/index.ts";
import { APPROXIMATED } from "../src/converter/reasons.ts";
import { markdownToAdf, markdownToWiki } from "../src/index.ts";
import { readWiki } from "../src/wiki/read.ts";
import { remembered } from "./check.ts";
import type { Check, Note } from "./check.ts";
import { orFalse } from "./comparison.ts";
import { specification } from "./corpus.ts";
import { A_LOT, codes, DOCUMENTS, documents, gaps, lines, MARKDOWN, mixedMarkdown, NARROW, neighbours, RARE, sources, texts, WIDE } from "./domains.ts";
import { agree, identical, notesOfAdf, notesOfMarkdown } from "./second.ts";
import { codesIn, hasLineEnd, keepsText, leaving, linksAreSafe, shows } from "./text.ts";

const up = (to: number) => Array.from({ length: to }, (_, i) => i + 1);

export const CONVERTING: Check[] = [
  { name: "examples", domain: () => ({ size: DOCUMENTS.length, at: (index: number) => DOCUMENTS[index] }) },
  { name: "the examples of the specification", domain: specification },
  { name: "rare inputs", domain: () => ({ size: RARE.length, at: (index: number) => RARE[index] }) },
  ...up(4).map(n => ({ name: `${n} of ${MARKDOWN.length} pieces of Markdown`, full: n > 3, domain: () => sources(MARKDOWN, n) })),
  ...up(3).map(n => ({ name: `text of ${n} of ${WIDE.length} characters, everywhere`, full: n > 2, domain: () => texts(WIDE, n) })),
  ...[3, 4].map(n => ({ name: `text of ${n} of ${NARROW.length} characters, everywhere`, full: n > 3, domain: () => texts(NARROW, n) })),
  ...up(4).map(n => ({ name: `code blocks of ${n} symbols, everywhere`, full: n > 3, domain: () => codes(n) })),
  ...up(4).map(n => ({ name: `lines of ${n} words and formats, everywhere`, full: n > 3, domain: () => lines(n) })),
  ...up(5).map(n => ({ name: `documents of ${n} blocks`, full: n > 4, domain: () => documents(n) })),
  { name: "two blocks next to each other, indented in every way", domain: neighbours },
  { name: "what Jira lacks, two of it next to each other, everywhere", domain: gaps },
  { name: "Markdown by chance", domain: () => mixedMarkdown(100_000) },
  { name: "a lot of Markdown by chance", full: true, domain: A_LOT },
].map(check => ({ ...check, wrong }));

type Notes = ReturnType<typeof notesOfMarkdown>;
type Shown = { target: "wiki" | "ADF"; newline: Newline; shown: AdfNode[]; warnings: Difference[] };

const convert = (markdown: string, newline: Newline) => ({ v2: markdownToWiki(markdown, { newline }), v3: markdownToAdf(markdown, { newline }) });
/** What the library makes of an input, if nobody tells it more. */
export const converted = remembered(markdown => convert(markdown, "break"));

function wrong(markdown: string, note: Note): string | undefined {
  const root = parseMarkdown(markdown);
  // What the parser says of places is about this.
  const source = plainLines(markdown);
  const both = (newline: Newline): string | undefined => {
    const { v2, v3 } = newline === "break" ? converted(markdown) : convert(markdown, newline);
    return wrongIn(source, root, { target: "wiki", newline, shown: readWiki(v2.wiki), warnings: v2.warnings }, note) ?? wrongIn(source, root, { target: "ADF", newline, shown: v3.adf.content, warnings: v3.warnings }, note);
  };
  const found = both("break");
  if (found !== undefined || !hasLineEnd(root)) return found;
  const other = both("space");
  return other && `${other}, with a line end as a space`;
}

function wrongIn(markdown: string, root: Root, { target, newline, shown, warnings }: Shown, note: Note): string | undefined {
  const all = markdown.split("\n");
  for (const { line, source, reason } of warnings) {
    note(reason.replace(/^Jira/, target), source === markdown ? JSON.stringify(source) : `${JSON.stringify(source)} in ${JSON.stringify(markdown)}`);
    if (source === "" || !(all[line - 1] ?? "").includes(source.split("\n")[0])) return `${target}: ${JSON.stringify(source)} is not in line ${line}`;
  }
  if (warnings.some(({ line }, i) => i > 0 && line < warnings[i - 1].line)) return `${target} does not report in the order of the text`;
  const [unsupported, approximated] = (["unsupported", "approximated"] as const).map(kind => warnings.filter(one => one.kind === kind));
  const codes = codesIn(root, markdown);
  const changed = unsupported.find(({ source }) => !shows(source, shown, codes));
  if (changed) return `${target} does not show ${JSON.stringify(changed.source)} as it is`;

  const notes = notesOfAdf(shown, target === "ADF");
  const exact = notesOfAdf(shown, true);
  let agreed: Notes | undefined;
  let same = false;
  let closest = root;
  for (const meant of unsupported.length > 0 ? leaving(root, markdown, unsupported, shown) : [root]) {
    // Only wiki markup cannot go on counting after a paragraph, or have code in a link.
    if (orFalse(() => agree(notesOfMarkdown(meant, newline, target === "wiki"), notes))) [agreed, closest] = [agreed ?? notesOfMarkdown(meant, newline, false), meant];
    if ((same = orFalse(() => identical(notesOfMarkdown(meant, newline, false), exact)))) {
      closest = meant;
      break;
    }
  }
  if (!agreed && !same) return `${target} shows something else, apart from what it reports`;
  if (same && approximated.length > 0) return `${target} differs in nothing, but ${JSON.stringify(approximated[0].source)} is reported`;
  if (!same && approximated.length === 0) return `${target} differs in something that is not reported`;
  const other = same ? undefined : wronglyReported(agreed!, exact, approximated.map(({ reason }) => reason));
  if (other) return `${target} ${other}`;
  if (!linksAreSafe(shown)) return `${target} has an unsafe link`;
  return keepsText(closest, shown) ? undefined : `${target} lost some text`;
}

/** Which reasons a difference can have, by what differs in the notes of the second comparison. */
const { alignment, imageLine, description, title, language, codeEdges, codeFormat, codeInLink, codeSymbols, symbols, linkSymbols, address, joinedList } = APPROXIMATED;
const REASONS: [differs: (one: Notes[number], other: Notes[number]) => boolean, reasons: string[]][] = [
  [(one, other) => one.more !== other.more && one.at.endsWith("table"), [alignment]],
  [(one, other) => one.more !== other.more && one.at.endsWith("image"), [imageLine, description, title]],
  [(one, other) => one.more !== other.more && one.at.endsWith("code"), [language, codeEdges]],
  [(one, other) => one.more !== other.more && !/(table|image|code)$/.test(one.at), [title]],
  [(one, other) => one.looks !== other.looks, [codeFormat, codeInLink, codeSymbols, symbols]],
  [(one, other) => one.to !== other.to, [linkSymbols, address, codeInLink]],
];

/** Every kind of difference is reported, and every reason that is reported is one of a difference. */
function wronglyReported(meant: Notes, shown: Notes, reported: string[]): string | undefined {
  // With lists that became one, the places are other ones.
  if (reported.includes(joinedList) || meant.length !== shown.length) return undefined;
  const found = REASONS.filter(([differs]) => meant.some((note, i) => differs(note, shown[i]))).map(([, reasons]) => reasons);
  const missing = found.find(reasons => !reasons.some(reason => reported.includes(reason)));
  if (missing) return `does not report any of ${JSON.stringify(missing)}`;
  const needless = reported.find(reason => !found.flat().includes(reason));
  return needless && `reports needlessly ${JSON.stringify(needless)}`;
}

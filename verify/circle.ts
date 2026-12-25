// Takes Markdown to Jira and all the way back, and asks cmark-gfm, the parser of GitHub, whether it still
// means the same:
//
//   REST v2   Markdown → ADF → wiki markup → (Atlassian's parser) → ADF → Markdown
//   REST v3   Markdown → ADF → Markdown
//
// cmark-gfm reads both ends, so all that is left to do is to compare two of its trees. Neither our own parser nor the
// comparison of the library has a say in that. The second comparison is asked as well: it also knows tags such as <b>.
//
// Only what is converted without a warning has to come back, apart from what verify/gaps.ts lists: there our
// parser is known not to read what GitHub reads. It cannot tell everything: what is wrong on
// the way there and wrong in the same way on the way back looks right, and in v3 nobody else reads the ADF.
import { parseMarkdown } from "../src/gfm/parse.ts";
import { adfToMarkdown, wikiToMarkdown } from "../src/index.ts";
import { asLetters, doubted } from "./back.ts";
import type { Check, Note } from "./check.ts";
import { cmark } from "./cmark.ts";
import type { CmarkNode } from "./cmark.ts";
import { orFalse } from "./comparison.ts";
import { converted } from "./conversion.ts";
import { specification } from "./corpus.ts";
import { A_LOT, DOCUMENTS, documents, gaps, lines, MARKDOWN, mixedMarkdown, NARROW, neighbours, sources, texts } from "./domains.ts";
import type { Domain } from "./domains.ts";
import { reference, textOf } from "./reference.ts";
import { address, highlighting, identical, notesOfMarkdown } from "./second.ts";

/** A sign with its looks, a space, a line break, or an image. */
type Piece = { sign: string; looks: string } | { image: string };
type Block = [type: string, ...says: unknown[]];

const BREAK: Piece = { sign: "\n", looks: "" };
const SPACE: Piece = { sign: " ", looks: "" };
const LOOKS = new Set(["strong", "emph", "strikethrough"]);
const isLineBreak = (html: string) => /<br/i.test(html) && /^(<br\s*\/?>|\s)*$/i.test(html);
const isComment = (html: string) => /^(<!--[^]*?-->|\s)*$/.test(html);

/** Pairs of tags such as <b> come back as Markdown, which cmark-gfm does not take for the same. */
class OtherHtml extends Error {}

function piecesOf(nodes: CmarkNode[], looks: string[], isHeader: boolean): Piece[] {
  const signs = (text: string, marks: string[]) => Array.from(text.replaceAll("\u200b", ""), (sign): Piece =>
    /[ \t\r\n\f]/.test(sign) ? SPACE : { sign, looks: /\s/.test(sign) ? "" : [...new Set(marks)].sort().join() });
  return nodes.flatMap((node): Piece[] => {
    if (typeof node === "string") return signs(node, looks);
    const [type, says, inside] = node;
    if (LOOKS.has(type)) return piecesOf(inside, isHeader && type === "strong" ? looks : [...looks, type], isHeader);
    if (type === "link") return piecesOf(inside, [...looks, `to ${address(says[0])} ${says[1]}`], isHeader);
    if (type === "code") return signs(says[0], [...looks, "code"]);
    if (type === "softbreak" || type === "linebreak") return [BREAK];
    if (type === "image") return [{ image: JSON.stringify([address(says[0]), says[1], inside.map(textOf).join("").replaceAll(/\s+/g, " ").trim()]) }];
    if (type === "html_inline" && isLineBreak(says[0])) return [BREAK];
    if (type === "html_inline" && isComment(says[0])) return [];
    if (type === "html_inline") throw new OtherHtml();
    throw new Error(`Unknown ${type}`);
  });
}

/** What can be seen of a line: one space where there are several, none at its edges, and no empty line at the end. */
function seenIn(pieces: Piece[]): string[] {
  const out: string[] = [];
  let gap = "";
  for (const piece of pieces) {
    if (piece === BREAK) gap = `${gap.trimEnd() || gap.replaceAll(" ", "")}\n`;
    else if (piece === SPACE) gap ||= out.length > 0 ? " " : "";
    else {
      out.push(gap + JSON.stringify(piece));
      gap = "";
    }
  }
  return out;
}

/** A paragraph. An image in it is a block of its own in Jira, and the line breaks next to it end its line. */
function paragraph(nodes: CmarkNode[], isHeader = false): Block[] {
  const out: Block[] = [];
  let line: Piece[] = [];
  const end = () => {
    const seen = seenIn(line);
    if (seen.length > 0) out.push(["paragraph", seen]);
    line = [];
  };
  for (const piece of piecesOf(nodes, [], isHeader)) {
    if ("image" in piece) {
      end();
      out.push(["image", piece.image]);
    } else if (line.length > 0 || out.length === 0 || (piece !== BREAK && piece !== SPACE)) line.push(piece);
  }
  end();
  return out;
}

/** `isWiki` is for what wiki markup has no paragraphs for: in a list item, an empty line is between them. */
function blocksOf(nodes: CmarkNode[], isWiki: boolean): Block[] {
  return nodes.flatMap((node): Block[] => {
    if (typeof node === "string") throw new Error("Text outside of a block");
    const [type, says, inside] = node;
    switch (type) {
      case "paragraph":
        return paragraph(inside);
      case "heading": {
        const line = paragraph(inside);
        return line.length > 0 ? [["heading", says[0], line]] : [];
      }
      case "block_quote": {
        const blocks = blocksOf(inside, isWiki);
        return blocks.length > 0 ? [["quote", blocks]] : [];
      }
      case "list":
        return [["list", says[0], inside.map(item => itemOf(blocksOf((item as Exclude<CmarkNode, string>)[2], isWiki), isWiki))]];
      case "code_block":
        // The first word says the language. Nobody sees whether empty lines at the end are in the code.
        return [["code", highlighting(/^\S*/.exec(says[0])![0]), says[1].replace(/\n+$/, "")]];
      case "thematic_break":
        return [["rule"]];
      case "table":
        return [["table", inside.map(row => (row as Exclude<CmarkNode, string>)[2].map(cell => paragraph((cell as Exclude<CmarkNode, string>)[2], (row as CmarkNode)[0] === "table_header")))]];
      case "html_block":
        if (isLineBreak(says[0]) || isComment(says[0])) return [];
        throw new OtherHtml();
      default:
        throw new Error(`Unknown ${type}`);
    }
  });
}

function itemOf(blocks: Block[], isWiki: boolean): Block[] {
  if (!isWiki) return blocks;
  const out: Block[] = [];
  for (const block of blocks) {
    const last = out.at(-1);
    if (last?.[0] !== "paragraph" || block[0] !== "paragraph") out.push(block);
    else {
      const [first, ...others] = block[1] as string[];
      out[out.length - 1] = ["paragraph", [...(last[1] as string[]), `\n\n${first}`, ...others]];
    }
  }
  return out;
}

const readBy = (markdown: string, isWiki: boolean) => JSON.stringify(blocksOf(cmark(markdown), isWiki));
/** The same for the second comparison, which knows pairs of tags, too. */
const meansTheSame = (one: string, other: string) => orFalse(() => {
  const [meant, seen] = [one, other].map(markdown => notesOfMarkdown(asLetters(parseMarkdown(markdown)), "break", false));
  return identical(meant, seen);
});

function wrongAfterCircle(markdown: string, note: Note): string | undefined {
  // The number of a line end is one in the tree as well, but GitHub shows a space there. The documentation says so.
  if (/&#(?:0*10|x0*a);/i.test(markdown)) return undefined;
  const { v2, v3 } = converted(markdown);
  for (const { name, warnings, back } of [{ name: "v2", ...v2, back: () => wikiToMarkdown(v2.wiki) }, { name: "v3", ...v3, back: () => adfToMarkdown(v3.adf) }]) {
    if (warnings.length > 0) continue;
    const again = back();
    const came = `came back through ${name} as ${JSON.stringify(again.markdown)}`;
    if (doubted(again.warnings)) return `${came}, which ${doubted(again.warnings)}`;
    if (again.warnings.length > 0) {
      for (const { reason } of again.warnings) note(`${name}: comes back with a warning "${reason}", so it is not compared`, JSON.stringify(markdown));
      continue;
    }
    // Wiki markup needs a space that nobody sees for an empty line.
    if (!meansTheSame(markdown, markdown.includes("\u200b") ? again.markdown : again.markdown.replaceAll("\u200b", ""))) return came;
    try {
      if (readBy(markdown, name === "v2") === readBy(again.markdown, name === "v2")) continue;
      const { verdict, why } = reference(markdown, parseMarkdown);
      if (verdict !== "known") return `${came}, says GitHub`;
      note(`${name}: not read as on GitHub: ${why}`, JSON.stringify(markdown));
    } catch (error) {
      if (!(error instanceof OtherHtml)) throw error;
      note(`${name}: has HTML other than <br> and comments, so GitHub is not asked`, JSON.stringify(markdown));
    }
  }
  return undefined;
}

const circle = (what: string, domain: () => Domain<string>, full = false): Check => ({ name: `there and back: ${what}`, full, domain, wrong: wrongAfterCircle });

export const CIRCLE: Check[] = [
  circle("the examples of the specification", specification),
  circle("examples", () => ({ size: DOCUMENTS.length, at: index => DOCUMENTS[index] })),
  ...[1, 2, 3].map(size => circle(`${size} of ${MARKDOWN.length} pieces of Markdown`, () => sources(MARKDOWN, size), size > 2)),
  ...[1, 2, 3].map(size => circle(`${size} of ${NARROW.length} characters everywhere`, () => texts(NARROW, size), size > 1)),
  ...[1, 2, 3].map(size => circle(`${size} words and formats everywhere`, () => lines(size), size > 2)),
  ...[1, 2, 3, 4].map(size => circle(`${size} blocks of Markdown`, () => documents(size), size > 3)),
  circle("Markdown by chance", () => mixedMarkdown(10_000)),
  circle("a lot of Markdown by chance", A_LOT, true),
  circle("what Jira lacks, next to each other", gaps, true),
  circle("two blocks next to each other, indented in every way", neighbours, true),
];

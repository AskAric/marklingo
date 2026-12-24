// What is compared: blocks and lines of text, spelled the same way whether they come from Markdown or from Jira.
import { languageOf } from "../util/languages.ts";
import { trim } from "../util/spaces.ts";

/** What can be seen to differ, and is still the closest form there is. */
export const TOLERANCES = [
  "alignment", // Columns of a table are on the left, not in the middle or on the right.
  "checkbox", // The checkbox of a task is the sign ☑ or ☐ before the text.
  "imageLine", // An image that shares its line with something has a line of its own.
  "description", // The description of an image has lost some signs, or is not there.
  "title", // A link or image has lost its title.
  "language", // A code block has lost its language.
  "codeEdges", // A code block has lost the empty lines around it, the spaces at its end, or the indentation all of its lines share.
  "codeFormat", // Code has no bold, italics, strikethrough or underline.
  "codeInLink", // Code in a link is text.
  "codeSymbols", // The signs \ and | in code do not look like code. Spaces next to them run together.
  "symbols", // The signs in SYMBOLS and BARS have no bold, italics, strikethrough or underline.
  "linkSymbols", // The signs in BARS are no part of the link they are in, unless there is nothing else in it.
  "address", // An address that was no link is a link to itself.
] as const;
export type Tolerance = (typeof TOLERANCES)[number];
export type Tolerated = ReadonlySet<Tolerance>;

/** A block: its kind, its numbers, and what is in it. Holds everything that can be seen, so equal blocks mean the same. */
export type Meaning = (string | number | Meaning | Line | Detail)[];
/** Something that only counts where `unless` is not tolerated. */
type Detail = { unless: Tolerance; value: string };
/** The paragraphs of a line of text, which have a blank line between them. */
export type Line = { paragraphs: Part[][] };
/** `marks` are formats, "sub", "sup", "code", "link:" with an address, "title:" with the title of a link, and "break" for a line break. */
export type Part = { text: string; marks: string[]; image?: Meaning };

export const FORMATS = ["em", "strike", "strong", "underline"];

export const space: Part = { text: " ", marks: [] };
export const newLine: Part = { text: "\n", marks: ["break"] };

/** Whether a mark is a link. */
export const isLink = (mark: string) => mark.startsWith("link:");

export function link(href: string): string {
  // A browser leaves out the spaces around an address.
  const url = trim(href, " \t\r\n\f").replace(/%(?![\da-f]{2})/gi, "%25").replace(/[\s[\]{}|\\^"<>`!]/g, char => (char === "!" ? "%21" : encodeURIComponent(char)));
  return `link:${URL.canParse(url) ? new URL(url).href : url}`;
}

/** Whether there is anything to see. */
export const shows = ({ text, image }: Part) => image !== undefined || /[^ \t\r\n\f\u200b]/.test(text);

export function block(kind: string, pieces: Part[], ...details: number[]): Meaning[] {
  if (pieces.some(({ image }) => image)) return unknown({ type: "image in a line" });
  return pieces.some(shows) ? [[kind, ...details, { paragraphs: [pieces] }]] : [];
}
/** A paragraph, and the images that cut it in pieces. */
export function paragraph(pieces: Part[]): Meaning[] {
  const out: Meaning[] = [];
  let from = 0;
  for (const [i, { image }] of pieces.entries()) {
    if (!image) continue;
    out.push(...block("p", pieces.slice(from, i)), [...image, { unless: "imageLine", value: sharesLine(pieces, i) ? "shared" : "own" }]);
    // The line breaks after it only end its line.
    for (from = i + 1; from < pieces.length && !pieces[from].image && !shows(pieces[from]); ) from++;
  }
  return [...out, ...block("p", pieces.slice(from))];
}

/** Whether there is anything else to see between the line breaks around `at`. */
function sharesLine(pieces: Part[], at: number): boolean {
  for (const step of [-1, 1]) {
    for (let i = at + step; pieces[i] && !pieces[i].marks.includes("break"); i += step) if (shows(pieces[i])) return true;
  }
  return false;
}

export const image = (url: string, description: string, title = ""): Meaning =>
  ["image", link(url), { unless: "description", value: description.replace(/\s+/g, " ").trim() }, { unless: "title", value: title }];
export const code = (text: string, language: string): Meaning => ["code", outdent(text), { unless: "codeEdges", value: text }, { unless: "language", value: languageOf(language) }];
export const quote = (blocks: Meaning[]): Meaning[] => (blocks.length > 0 ? [["quote", ...blocks]] : []);

/** Code without the empty lines around it, and without the indentation all of its lines share. */
function outdent(code: string): string {
  const lines = code.trimEnd().split("\n");
  const filled = lines.filter(line => line.trim());
  const shared = [...(filled[0] ?? [])].findIndex((char, i) => char.trim() || filled.some(line => line[i] !== char));
  return lines.slice(lines.indexOf(filled[0])).map(line => line.slice(shared)).join("\n");
}

export const listItem = (blocks: Meaning[], checkbox: "checkbox" | "none"): Meaning => ["item", { unless: "checkbox", value: checkbox }, ...lines(blocks)];

/** The content of an item or cell, whose paragraphs are one text. */
function lines(blocks: Meaning[]): Meaning[] {
  const out: Meaning[] = [];
  for (const next of blocks) {
    const last = out.at(-1);
    if (last?.[0] === "p" && next[0] === "p") for (const one of (next[1] as Line).paragraphs) (last[1] as Line).paragraphs.push(one);
    else out.push(next);
  }
  return out;
}

/** A header is bold already. */
export const cellOf = (isHeader: boolean, blocks: Meaning[]): Meaning => (isHeader ? ["header", ...lines(blocks).map(unbold)] : ["cell", ...lines(blocks)]);

function unbold(block: Meaning): Meaning {
  if (block[0] !== "p") return block;
  const { paragraphs } = block[1] as Line;
  return ["p", { paragraphs: paragraphs.map(pieces => pieces.map(piece => ({ ...piece, marks: piece.marks.filter(mark => mark !== "strong") }))) }];
}

export function table(rows: Meaning[][], align: (string | null)[]): Meaning {
  const width = rows.reduce((most, row) => Math.max(most, row.length), 0);
  const sides = Array.from({ length: width }, (_, i) => align[i] ?? "left").join();
  return ["table", { unless: "alignment", value: sides }, ...rows.map(row => [...row, ...Array.from({ length: width - row.length }, (): Meaning => [row[0][0]])])];
}

/** What has no meaning here never means the same as anything. */
export function unknown({ type }: { type: string }): never {
  throw new Error(`Unknown ${type}`);
}

export function expect(type: string, ...types: string[]) {
  if (!types.includes(type)) unknown({ type });
}

// Whether two texts look the same to a reader.
import { FORMATS, isLink, link, newLine, space, TOLERANCES } from "./blocks.ts";
import type { Line, Meaning, Part, Tolerated } from "./blocks.ts";

const ALL: Tolerated = new Set(TOLERANCES);
const SYMBOLS = "*_-+^~{}\\!?#()";
const BARS = "[]|";

/** Whether `shown` means what was `meant`, apart from the differences that are tolerated. */
export function same(meant: Meaning[number], shown: Meaning[number], tolerated: Tolerated = ALL): boolean {
  if (Array.isArray(meant)) return Array.isArray(shown) && meant.length === shown.length && meant.every((part, i) => same(part, shown[i], tolerated));
  if (typeof meant !== "object") return meant === shown;
  if (typeof shown !== "object" || Array.isArray(shown)) return false;
  if ("unless" in meant) return "unless" in shown && (tolerated.has(meant.unless) || meant.value === shown.value);
  return "paragraphs" in shown && sameLine(partsOf(meant, tolerated), partsOf(shown, tolerated), tolerated);
}

function sameLine(meant: Part[], shown: Part[], tolerated: Tolerated): boolean {
  const unlinked = tolerated.has("address") ? withoutOwnLinks(shown) : shown;
  // The characters of a link share their marks, so a long address is compared once, and not for each of them.
  const known = new Map<string[], { other: string[]; same: boolean }>();
  const looksSame = (marks: string[], other: string[]) => {
    if (known.get(marks)?.other !== other) known.set(marks, { other, same: equal(marks, other) });
    return known.get(marks)!.same;
  };
  return meant.length === shown.length && meant.every(({ text, marks }, i) => text === shown[i].text && (looksSame(marks, shown[i].marks) || equal(marks, unlinked[i].marks)));
}

/** The same line, where an address that links to itself is no link. */
function withoutOwnLinks(parts: Part[]): Part[] {
  const runs: Part[][] = [];
  for (const part of parts) {
    const run = runs.at(-1);
    if (run && hrefOf(run[0]) === hrefOf(part)) run.push(part);
    else runs.push([part]);
  }
  return runs.flatMap(run => {
    const href = hrefOf(run[0]);
    if (href === undefined || link(run.map(part => part.text).join("")) !== href) return run;
    return run.map(({ text, marks }) => ({ text, marks: marks.filter(mark => mark !== href) }));
  });
}

/** What a line shows: characters and pieces of code, one space where there are any, and every line break. */
function partsOf({ paragraphs }: Line, tolerated: Tolerated): Part[] {
  return paragraphs.flatMap((pieces, i) => {
    const looks = joined(pieces.map(({ text, marks }) => ({ text, marks: marksOf(marks, tolerated) })));
    const onBars = linksOnBars(looks);
    const parts = trimmed(looks.flatMap(look => split(look, tolerated.has("linkSymbols") && !onBars.has(look), tolerated)));
    return i === 0 ? parts : [newLine, newLine, ...parts];
  });
}

/** Every mark that counts, once and in order. */
function marksOf(marks: string[], tolerated: Tolerated): string[] {
  let all = [...new Set(marks)].sort();
  if (tolerated.has("title")) all = all.filter(mark => !mark.startsWith("title:"));
  if (tolerated.has("codeInLink") && all.some(isLink)) all = all.filter(mark => mark !== "code");
  if (tolerated.has("codeFormat") && all.includes("code")) all = all.filter(mark => !FORMATS.includes(mark));
  return all;
}

/** `unlinked` is whether the signs in BARS are no part of a link. */
function split({ text, marks }: Part, unlinked: boolean, tolerated: Tolerated): Part[] {
  if (marks.includes("break")) return [newLine];
  if (!marks.includes("code")) return characters(text, marks, unlinked, tolerated);
  return text.split(tolerated.has("codeSymbols") ? /([\\|])/ : /(?!)/).flatMap((piece, i) => {
    if (i % 2) return characters(piece, marks.filter(mark => mark !== "code"), unlinked, tolerated);
    const [from, to] = edges(piece);
    const code = piece.slice(from, to);
    return [...characters(piece.slice(0, from), [], unlinked, tolerated), ...(code ? [{ text: code, marks }] : []), ...characters(piece.slice(to), [], unlinked, tolerated)];
  });
}

/** Where the text without the spaces around it starts and ends. */
function edges(text: string): [number, number] {
  const isSpace = (char: string) => /[\s\u200b]/.test(char);
  let from = 0;
  let to = text.length;
  while (from < to && isSpace(text[from])) from++;
  while (to > from && isSpace(text[to - 1])) to--;
  return [from, to];
}

function characters(text: string, marks: string[], unlinked: boolean, tolerated: Tolerated): Part[] {
  const unformatted = tolerated.has("symbols") ? marks.filter(mark => !FORMATS.includes(mark)) : marks;
  const bars = unlinked ? unformatted.filter(mark => !isLink(mark) && !mark.startsWith("title:")) : unformatted;
  return [...text].filter(char => char !== "\u200b").map(char => {
    if (/[ \t\r\n\f]/.test(char)) return space;
    // Other spaces, such as &nbsp; and the wide one of Chinese text, all show.
    return { text: char, marks: /\s/.test(char) ? [] : BARS.includes(char) ? bars : SYMBOLS.includes(char) ? unformatted : marks };
  });
}

const hrefOf = (part: Part) => part.marks.find(isLink);

/** The pieces of links that are on nothing but the signs in BARS. A link may go on after a line break. */
function linksOnBars(looks: Part[]): Set<Part> {
  const out = new Set<Part>();
  let link: Part[] = [];
  const end = () => {
    if (link.every(({ text }) => /^[[\]|\s\u200b]*$/.test(text))) for (const look of link) out.add(look);
    link = [];
  };
  for (const look of looks) {
    if (look.marks.includes("break")) continue;
    const href = hrefOf(look);
    if (link.length > 0 && hrefOf(link[0]) !== href) end();
    if (href !== undefined) link.push(look);
  }
  end();
  return out;
}

/** Neighbours that look the same are one text, but every line break counts. */
function joined(pieces: Part[]): Part[] {
  const out: Part[] = [];
  for (const piece of pieces) {
    const last = out.at(-1);
    if (last && !piece.marks.includes("break") && equal(last.marks, piece.marks)) out[out.length - 1] = { ...last, text: last.text + piece.text };
    else out.push(piece);
  }
  return out;
}

/** Leaves one space where there are several, and nothing at the edges of a line. */
function trimmed(parts: Part[]): Part[] {
  const out: Part[] = [];
  let gap: Part[] = [];
  for (const part of parts) {
    if (part === newLine) {
      if (gap[0] === space) gap = [];
      gap.push(part);
    } else if (part === space) {
      if (gap.length === 0) gap = [part];
    } else {
      // An empty line in front of the text can be seen.
      for (const one of gap) if (one === newLine || out.length > 0) out.push(one);
      out.push(part);
      gap = [];
    }
  }
  return out;
}

const equal = (a: string[], b: string[]) => a.length === b.length && a.every((mark, i) => mark === b[i]);

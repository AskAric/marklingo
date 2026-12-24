// What Jira Cloud reads as markup. Found by posting text and reading it back; its own help covers only the basics.

import { TEXT_COLOR } from "../adf/adf.ts";
import { SPACES } from "../util/spaces.ts";

const WORD = /[\p{L}\p{N}]/u;
const EMOTICON = /^\((?:y|n|i|x|on|off|flag|flagoff|\*[rgby]?|[!?/+-])\)/i;
/** Reads as nothing, but stops what surrounds it from being read as one piece of markup. */
export const SEPARATOR = "{color}{color}";
/** An address Jira shows unchanged. Others hold characters that it would read as markup. */
const SIMPLE_ADDRESS = /^https?:\/\/(?:[\w\-./=&%#~+,@]|\?(?!\?)|:(?![dp](?![a-z0-9])))*[\w/](?=\s|$)/i;

/** Something that no neighbour can turn into markup. The color is that of ordinary text. */
export const bare = (char: string) => `{color:${TEXT_COLOR}}${char}{color}`;

/** Braces before what `bare` makes, which would open code with the brace of its color. */
const BRACES = /(?<!\{)\{+(?=\\[!#%()*+\-?@[\]^_{|}~\\])/g;

const MACRO = "\\{(?:adf|anchor|code|color|loremipsum|noformat|panel|quote)";
/** In a table, Jira looks for the end of a macro even if its start is escaped, and takes in all the cells up to there. */
const MACRO_IN_CELL = new RegExp(`^${MACRO}:`, "i");
export const hasMacro = (text: string) => new RegExp(`${MACRO}:`, "i").test(text);
/** High or low text shows nothing at all if a macro is in it, also where that is escaped. */
const RAISED_MACRO = new RegExp(`^${MACRO}[:}]`, "i");

/** Two backslashes are a line break, unless there is another one in the same word. */
const SHARE = /^\\\\[\p{L}\p{N}]/u;
/** A word up to its last backslash. */
const TO_BACKSLASH = /(?<!\S)\S*\\/g;

/** Words in brackets, as in **[Important]**. They stay as they are where Jira forgets the escapes. */
const TAG = /^\[([\p{L}\p{N}][\p{L}\p{N} ]*)\]/u;

export const isSimpleAddress = (url: string) => SIMPLE_ADDRESS.exec(url)?.[0] === url;

/** Whether an address can also stand in brackets, where Jira reads its text as markup. */
export function isPlainAddress(url: string): boolean {
  const lone = loneSymbols(url);
  return isSimpleAddress(url) && [...url.matchAll(/[^a-z0-9:]/gi)].every(({ 0: c, index: i }) =>
    lone.includes(c) || !needsEscape(c, charBefore(url, i), charAfter(url, i), url.slice(i), false));
}

export const isSpace = (c: string | undefined) => c === undefined || /\s/.test(c);

/** Whether plain *x* is read as formatting when this character touches it. */
export const isClear = (c: string | undefined) => isSpace(c) || /["#$%&'(),./:;<=>@`]/.test(c!);

export type Part = { text: string; escaped: boolean };

/** Escapes what Jira would read as markup. Adjacent characters of the same kind form one part. */
export function escape(text: string, at: { delimiters: string[]; lineStart: boolean; linkable: boolean; inCell: boolean; after: string | undefined }): Part[] {
  const parts: Part[] = [];
  /** Whether there are only spaces in the last part. */
  let isSpaces = true;
  const push = (text: string, escaped = false) => {
    const last = parts.at(-1);
    if (last?.escaped === escaped) last.text += text;
    else parts.push({ text, escaped });
    isSpaces = (isSpaces || last?.escaped !== escaped) && !text.trim();
  };
  const marked = at.delimiters.length > 0;
  const raised = at.delimiters.some(delimiter => "~^".includes(delimiter));
  const lone = marked ? loneSymbols(text) : [];
  // Looked up for all of the text at once, because looking ahead from every character would take very long.
  const inBraces = placesOf(BRACES, text);
  const beforeBackslash = placesOf(TO_BACKSLASH, text);
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const rest = text.slice(i);
    const before = charBefore(text, i);
    const after = charAfter(text, i);
    // Formatted text is read again on its own, so each run of it has a start too.
    const last = parts.at(-1);
    const start = (at.lineStart || marked) && (!last || (marked && last.escaped) || (isSpaces && (marked || parts.length === 1)));
    const address = /^(?:https?|ftps?):\/\/|^mailto:/i.exec(rest)?.[0];
    if (address) {
      const whole = at.linkable && !marked && isSpace(before) ? SIMPLE_ADDRESS.exec(rest)?.[0] : undefined;
      if (whole && isSpace(text[i + whole.length] ?? at.after)) {
        push(whole);
        i += whole.length - 1;
      } else {
        const scheme = address.slice(0, address.indexOf(":"));
        push(scheme + SEPARATOR);
        i += scheme.length - 1;
      }
    } else if (c === "\\" && before !== c && SHARE.test(rest) && beforeBackslash.has(i + 2)) {
      push("\\\\");
      i++;
    } else if (c === "\\" && after !== undefined && /[!#%()*+\-?@[\]^_{|}~\\]/.test(after)) push(bare(c), true);
    else if (c === "{" && (inBraces.has(i) || (at.inCell && MACRO_IN_CELL.test(rest)) || (raised && RAISED_MACRO.test(rest)))) push(bare("\\{"), true);
    else if (start && /^(?:h[1-6]|bq)\./.test(rest)) push(SEPARATOR + c);
    else if (/^[:;][dp](?![a-z0-9])/i.test(rest)) push(c + SEPARATOR);
    else if (at.delimiters.includes(c)) push(`\\${c}`, true);
    else if (marked && at.linkable && TAG.test(rest)) {
      const [tag, words] = TAG.exec(rest)!;
      push(`\\[${words}\\]`);
      i += tag.length - 1;
    } else if (c === "?" && marked && before !== "?" && after === undefined) push(c);
    else if (lone.includes(c) && !(start && isSpace(after))) push(c);
    else if (needsEscape(c, before, after, rest, start)) push(`\\${c}`, true);
    else push(c);
  }
  return parts;
}

/** The place of every character in what `pattern` finds. */
function placesOf(pattern: RegExp, text: string): Set<number> {
  const places = new Set<number>();
  for (const { 0: found, index } of text.matchAll(pattern)) for (let i = 0; i < found.length; i++) places.add(index + i);
  return places;
}

function needsEscape(c: string, before: string | undefined, after: string | undefined, rest: string, start: boolean): boolean {
  if ("[]{}|".includes(c)) return true;
  if ("*_-+^~".includes(c)) return !quiet(before, after) || (start && "*-".includes(c));
  if (c === "#") return start;
  if (c === "?") return before === "?" || after === "?" || after === undefined;
  if (c === "!") return !(after && /[ \t\n]/.test(after)) && !(before && WORD.test(before));
  if (c === "(" && EMOTICON.test(rest)) return true;
  return "()".includes(c) && before !== undefined && ":;".includes(before);
}

/** Formatting characters that occur in one place only, as in C++ or +10%, so there is nothing to pair them with. */
function loneSymbols(text: string): string[] {
  return [..."_-+^~"].filter(c => {
    const active = [...text.matchAll(new RegExp(`\\${c}`, "g"))].map(match => match.index).filter(i => !quiet(charBefore(text, i), charAfter(text, i)));
    if (active.length === 0 || active.at(-1)! - active[0] >= active.length) return false;
    if (c !== "-") return true;
    // Dashes can also be a bullet, a rule, a long dash or part of an emoticon.
    const before = charBefore(text, active[0]) ?? "";
    const after = charAfter(text, active.at(-1)!) ?? "";
    return active.length < 4 && !/[:;]/.test(before) && (WORD.test(before) || WORD.test(after));
  });
}

/** Formatting characters inside a word, or standing alone, mean nothing to Jira. Next to a space such as &nbsp; they do. */
function quiet(before: string | undefined, after: string | undefined) {
  if (before === undefined || after === undefined) return false;
  return (WORD.test(before) && WORD.test(after)) || (SPACES.includes(before) && SPACES.includes(after));
}

function charBefore(text: string, i: number) {
  return i === 0 ? undefined : [...text.slice(Math.max(0, i - 2), i)].at(-1);
}

function charAfter(text: string, i: number) {
  const code = text.codePointAt(i + 1);
  return code === undefined ? undefined : String.fromCodePoint(code);
}

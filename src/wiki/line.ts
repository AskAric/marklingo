import { splitSpace, trim } from "../util/spaces.ts";
import { bare, escape, hasMacro, isClear, isMacro, isPlainAddress, isSimpleAddress, isSpace, SEPARATOR } from "./escape.ts";
import type { Part } from "./escape.ts";
import { byLink, DELIMITERS, isLevel } from "./span.ts";
import type { Span } from "./span.ts";

/**
 * Spells a line. What touches a span decides its spelling, so they are written in order.
 * `guarded` is for a cell in which Jira would look for the end of a link or image in the next ones.
 */
export function writeLine(spans: Span[], { inLink = false, inCell = false, guarded = false } = {}): string {
  const pieces: string[] = [];
  let isStart = true;
  const before = () => pieces.at(-1)?.at(-1);

  const groups = inLink ? [spans] : byLink(spans);
  groups.forEach((group, i) => {
    const after = firstChar(groups[i + 1]?.[0]);
    if (!inLink && group[0]?.href !== undefined) writeLink(group, group[0].href, after);
    else group.forEach((span, j) => writeSpan(span, group[j + 1] ? firstChar(group[j + 1]) : after));
  });
  // Right before a color, a brace would open code with the brace of the color.
  return pieces.join("").replaceAll(/(?<!\\\{)(?:\\\{)+(?=\{color:)/g, braces => bare("\\{").repeat(braces.length / 2));

  function put(piece: string) {
    if (piece) pieces.push(piece);
    isStart &&= !piece.trim();
  }

  /** Adds a piece. A backslash right before it could undo it, or be undone. */
  function add(piece: string) {
    if (/^[^\s\p{L}\p{N}]/u.test(piece) && before() === "\\") {
      // They all are in the last piece, because one at the start of a piece would have changed those before it.
      const last = pieces.pop()!;
      const text = trim(last, "\\", { start: false });
      pieces.push(text + bare("\\").repeat(last.length - text.length));
    }
    put(piece);
  }

  function writeSpan(span: Span, after: string | undefined) {
    if (span.kind === "text") return writeText(span, after);
    const code = span.text.replace(/[{}[\]]/g, "\\$&");
    if (hasMacro(span.text) || (guarded && /[[!]/.test(span.text))) add(bare(`{{${code}}}`));
    else add(isClear(before()) && isClear(after) && !isMacro(span.text) ? `{{${code}}}` : `{{{}${code}{}}}`);
  }

  function writeText(span: Span, after: string | undefined) {
    const delimiters = span.formats.map(format => DELIMITERS[format]);
    let parts = escape(span.text, { delimiters, lineStart: isStart, linkable: !inLink, after })
      .map(part => (inCell && part.escaped ? { ...part, text: part.text.replaceAll(guarded ? /\\[[|!]/g : "\\|", sign => bare(sign === "\\|" ? "|" : sign)) } : part));
    if (delimiters.length === 0) {
      for (const part of parts) add(part.text);
      return;
    }
    // At the end of formatted text, a backslash would undo the sign that ends it.
    parts = parts.flatMap(part => {
      if (part.escaped) return [part];
      const text = part.text.replace(/(?<![\s\\])[\s\\]+$/, "");
      return [{ text, escaped: false }, { text: part.text.slice(text.length).replaceAll("\\", bare("\\")), escaped: true }].filter(({ text }) => text);
    });
    // In 10^-3^ the symbol has to be up there as well. Escapes work there, but not for emoticons.
    const raised = span.formats.some(isLevel);
    const inside = ({ text, escaped }: Part) => (escaped ? text.replaceAll("\\(", `(${SEPARATOR}`).replaceAll("\\)", `${SEPARATOR})`) : text);
    if (raised) parts = [{ text: parts.map(inside).join(""), escaped: false }];
    parts.forEach((part, i) => {
      // Jira reads the inside of formatting twice, so an escape there wears off.
      // Characters that need one stay outside, unformatted.
      if (part.escaped) {
        add(part.text);
        return;
      }
      // Jira ignores formatting whose edge is a space.
      const [lead, core, tail] = splitSpace(part.text);
      put(lead);
      // A leading parenthesis could complete an emoticon such as (-) or :-(.
      // In a link, [^ and [~ would mean a file and a person.
      const plain = !raised && !/^[()]/.test(core) && isClear(before()) && isClear(tail || parts[i + 1]?.text[0] || after);
      if (core) add(wrap(core, delimiters, plain));
      put(tail);
    });
  }

  function writeLink(label: Span[], href: string, after: string | undefined) {
    const url = encodeAddress(href);
    if (label.length === 1 && label[0].text === url && isSimpleAddress(url)) {
      const delimiters = label[0].formats.map(format => DELIMITERS[format]);
      // On its own, Jira makes no link of an address that no browser could open, as in https://e.com:PORT/.
      if (delimiters.length === 0 && isSpace(before()) && isSpace(after) && URL.canParse(url)) {
        add(url);
        return;
      }
      const plain = isClear(before()) && isClear(after);
      if (isPlainAddress(url) && (plain || !delimiters.some(d => url.includes(d)))) {
        add(wrap(`[${url}]`, delimiters, plain));
        return;
      }
    }
    const [lead, text, tail] = splitSpace(writeLine(label, { inLink: true, inCell, guarded }));
    // A "!" here could pair with one in the text and read as an image.
    add(text ? `${lead}[${text}|${url.replaceAll("!", "%21")}]${tail}` : lead);
  }
}

/** Plain *x* works between spaces and most punctuation, {*}x{*} everywhere. */
function wrap(text: string, delimiters: string[], plain: boolean): string {
  const open = plain ? delimiters : delimiters.map(d => `{${d}}`);
  return open.join("") + text + open.toReversed().join("");
}

function firstChar(span: Span | undefined): string | undefined {
  if (!span) return undefined;
  if (span.href !== undefined) return "[";
  if (span.kind !== "text") return "{";
  return span.formats.length > 0 && !/\s/.test(span.text[0]) ? "{" : span.text[0];
}

export function encodeAddress(url: string) {
  return url.replace(/[\s[\]{}|\\^"<>`]|%(?![0-9a-f]{2})/gi, encodeURIComponent);
}

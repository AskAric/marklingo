// What a live Jira Cloud site made of wiki markup in December 2026. live.json has every spelling that was
// posted through REST v2, and what REST v3 then said it shows, in the notation of `show`.
// The names of a database in five of them were replaced afterwards by others of the same form.
// Not tried: Jira Data Center, a comment posted through REST v3, and what NOT_TRIED has below. docs/ is for the users of
// the library, so it says nothing of this.
// No Jira site is needed to run this, so it cannot tell whether Jira has changed since.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import type { AdfNode } from "../src/adf/adf.ts";
import { markdownToWiki } from "../src/index.ts";
import { readWiki } from "../src/wiki/read.ts";
import { codes, DOCUMENTS, documents, lines, texts, WIDE } from "../verify/domains.ts";
import type { Domain } from "../verify/domains.ts";
import { unsupportedIn } from "./jira.ts";

/** The long ones are a paragraph with the same thing in it many times. */
type Live = { spellings: Record<string, string>; long: { wiki: string; jira: string; times: number }[] };
const live: Live = JSON.parse(readFileSync(new URL("live.json", import.meta.url), "utf8"));
const posted: [wiki: string, jira: string][] = [
  ...Object.entries(live.spellings),
  ...live.long.map(({ wiki, jira, times }): [string, string] => [wiki.repeat(times), `p(${JSON.stringify(jira.repeat(times))})`]),
];
const wasPosted = (piece: string) => posted.some(([wiki]) => wiki.includes(piece));

/** Where the parser is known to differ from Jira: it has an empty line less. */
const DIFFERENT = [
  { wiki: "* \u00a0\n*# a\n* b", jira: 'ul(li(p("\u00a0"), ol(li(p("a")))), li(p("b")))', parser: 'ul(li(ol(li(p("a")))), li(p("b")))' },
];

describe("Atlassian's parser", () => {
  it("has 143 spellings to be compared on", () => assert.equal(new Set(posted.map(([wiki]) => wiki)).size, 143));

  // Also fails when a known difference is gone.
  it("reads them as Jira did, but for the known difference", () => {
    const read = posted.map(([wiki, jira]) => ({ wiki, jira, parser: showAll(readWiki(wiki)) }));
    assert.deepEqual(read.filter(({ jira, parser }) => jira !== parser), DIFFERENT);
  });
});

/** Markdown for which exactly this wiki markup was posted, and shown as meant. */
const TRIED = [
  "a **b** c", "这是**重点**内容", "un**believ**able", "这是*重点*内容", "这是~~重点~~内容", "a ***b*** c", "这是**参数 {a} 和 \\*b\\* 说明**内容",
  "a \\*b\\* c", "h1. 这不是标题", "bq. 这不是引用", "状态 :D 正常", "C:\\tmp\\new", "use `a_b*c*` now", "用`abc`试", "use `{{x}}` now",
  "```sql\nSELECT '{x}' | *;\n```", "```bash\nls -l\n```", "```yaml\na: 1\n```", "```\n{code} inside\n```",
  "[文档](https://example.com/a_b-c?a=1&b=2)", "见<https://example.com/a>，然后重启", "## 标题\n\n正文", "1. a\n2. b\n   - c\n3. d",
  "1. run\n   ```sql\n   SELECT 1;\n   ```\n2. done", "| A | B |\n| - | - |\n| a<br>b | c |", "| A | B |\n| - | - |\n| | c |",
];

/**
 * What the library writes and nobody has tried on a live site yet: only the parser says that it works.
 * Each has Markdown for it, and the piece of the wiki markup that is new. Once it was posted, it goes from here to live.json.
 */
const NOT_TRIED: Record<string, [markdown: string, piece: string]> = {
  "an empty line in a paragraph or list item": ["a<br><br>b", "a\n\\\\\nb"],
  "an empty line at the start of a paragraph": ["<br>a", "\u200b\na"],
  "a line break in a heading": ["# a<br>b", "h1. a \\\\ b"],
  "a line break after code in a list item": ["- a\n  ```\n  b\n  ```\n  c<br>d", "{noformat}\nc \\\\ d"],
  "two empty lines after a list, table or rule": ["- a\n\nb", "* a\n\n\nb"],
  "an item that starts with a nested list": ["- 1. a", "* \u200b\n*# a"],
  "a list in a list of its own kind": ["- a\n  - b\n    - c", "\n*** c"],
  "a numbered list in another": ["1. a\n   1. b", "\n## b"],
  "headings below the second level": ["### a", "h3. "],
  "code in a language other than SQL and shell": ["```python\na\n```", "{code:python}"],
  "code that has `{noformat}` in it": ["```\n{noformat}\n```", "{code}\n{noformat}"],
  "brackets in code": ["`[a]`", "{{\\[a\\]}}"],
  "a vertical bar in a table, or a backslash before a symbol": ["| a |\n| - |\n| b\\|c |", "b{color:#172b4d}|{color}c"],
  "a network path outside of code": ["a \\\\\\\\server\\share", "a \\\\server\\share"],
  "a space that does not break, in a text": ["a&nbsp;b", "a\u00a0b"],
  "the wide space of Chinese text": ["a\u3000b", "a\u3000b"],
  "words in brackets in bold": ["**[P0] a**", "*\\[P0\\] a*"],
  "underline inside a word": ["a<u>b</u>", "{+}b{+}"],
  "subscript": ["H<sub>2</sub>O", "{~}2{~}"],
  "superscript": ["m<sup>2</sup>", "{^}2{^}"],
  "formatting in the text of a link": ["[**a**](https://e.com/)", "[*a*|"],
  "a link split at brackets": ["[[a] b](https://e.com/)", "\\[[a|https://e.com/]\\]"],
  "an address that is not on the web": ["[a](tel:1)", "[a|tel:1]"],
  "a mail address": ["[a](mailto:b@e.com)", "[a|mailto:b@e.com]"],
  "an address that is not to be a link": ["[https://e.com/a](b.md)", "\\[https{color}{color}://e.com/a\\]"],
  "an address with a word in place of the port": ["https://e.com:PORT/", "[https://e.com:PORT/]"],
  "a bracket in a table cell, with one that ends it in a later cell": ["| [0 | 1] |\n| - | - |", "{color:#172b4d}\\[{color}0"],
  "the same in code": ["| `[0` | 1] |\n| - | - |", "{color:#172b4d}{{\\[0}}{color}"],
  "an exclamation mark in a table cell, with another in a later cell": ["| !0 | 1! |\n| - | - |", "{color:#172b4d}\\!{color}0"],
  "an exclamation mark at the end of a table cell, with another in a later cell": ["| !&#32; | b! |\n| - | - |", "||{color:#172b4d}\\!{color}||b!||"],
  "an exclamation mark before a tab": ["!\ta!", "\\!\ta!"],
  "a backslash at the end of bold text": ["**a\\\\** b", "{*}a{*}{color:#172b4d}\\{color} b"],
  "a brace before a vertical bar in a table": ["| {\\| |\n| - |", "{color:#172b4d}\\{{color}{color:#172b4d}|{color}"],
  "the name of a macro in a list": ["- {color:red}\n- :D", "* {color:#172b4d}\\{{color}color:red\\}\n* :{color}{color}D"],
  "the same in code in a list": ["- `{color:red}`\n- :D", "* {color:#172b4d}{{\\{color:red\\}}}{color}"],
  "an item with nothing but a space": ["- &nbsp;", "* \u200b\u00a0"],
  "the name of a macro high up": ["a<sup>{color}</sup>", "{^}{color:#172b4d}\\{{color}color\\}{^}"],
  "Markdown left as it is, with many signs in a row": ["![a](b.png)", "\\!\\[a\\](b.png)"],
  "an image": ["![a](https://e.com/i)", "!https://e.com/i|alt=a!"],
};

/** What Jira reads as markup in what the library writes: tags, escapes, markers at the start of a line, line breaks, images, and spaces and signs that cannot be seen. */
const PIECES = [
  /(?<![{\\])\{[^{}\s]+\}(?!\})|\{\{\{\}|\{\}\}\}/, /\\[*_\-+^~{}[\]|\\!?#()]/, /(?<![^\n])(?:h\d\.|[*#]+) /, /\n\\\\(?=\n)| \\\\ |\n{3,}/, /!https?:|\|alt=/, /[^\S \n]|\p{Cf}/u,
];
const MARKUP = new RegExp(PIECES.map(piece => piece.source).join("|"), "gu");

describe("what the library writes", () => {
  it("is what was posted to Jira", () => {
    const wasPostedWhole = (markdown: string) => {
      const result = markdownToWiki(markdown);
      return unsupportedIn(result).length === 0 && posted.some(([one]) => one === result.wiki);
    };
    assert.deepEqual(TRIED.filter(markdown => !wasPostedWhole(markdown)), []);
  });

  for (const [name, [markdown, piece]] of Object.entries(NOT_TRIED)) {
    it(`has not been tried: ${name}`, () => {
      assert.ok(markdownToWiki(markdown).wiki.includes(piece), "The library no longer writes this. Take it off the list.");
      assert.ok(!wasPosted(piece), "This was posted to Jira. Take it off the list.");
    });
  }

  // One piece at a time. That it also works next to every other one rests on the parser.
  it("has no other piece of markup that nobody has tried", () => {
    const all = <T>({ size, at }: Domain<T>) => Array.from({ length: size }, (_, i) => at(i));
    const unknown = new Map<string, string>();
    for (const markdown of [...DOCUMENTS, ...all(texts(WIDE, 1)), ...all(codes(2)), ...all(lines(2)), ...all(documents(3))]) {
      for (const [piece] of markdownToWiki(markdown).wiki.matchAll(MARKUP)) {
        const listed = wasPosted(piece) || Object.values(NOT_TRIED).some(([, known]) => known.includes(piece));
        if (!listed && !unknown.has(piece)) unknown.set(piece, markdown);
      }
    }
    assert.deepEqual([...unknown], []);
  });
});

const NAMES: Record<string, string> = {
  paragraph: "p", bulletList: "ul", orderedList: "ol", listItem: "li", blockquote: "quote", codeBlock: "code",
  tableRow: "tr", tableHeader: "th", tableCell: "td", hardBreak: "br", rule: "hr",
};

/**
 * A short way to write ADF, as in p("a ", strong("b")). It is the one live.json was recorded in, so it stays as it is.
 * It leaves out which emoji or image something is, and whether text is high or low.
 */
function show(node: AdfNode, inHeader = false): string {
  if (node.type === "text") return marksOf(node, inHeader).reduceRight((inner, mark) => `${mark}(${inner})`, JSON.stringify(node.text ?? ""));
  if (node.type === "hardBreak" || node.type === "rule") return NAMES[node.type];
  const name = node.type === "heading" ? `h${node.attrs?.level}` : NAMES[node.type] ?? node.type;
  const detail = node.attrs?.language ?? node.attrs?.url;
  return `${name}${detail ? `[${detail}]` : ""}(${showAll(node.content ?? [], inHeader || node.type === "tableHeader")})`;
}

/** Jira may split a text into several that look the same. That is no difference. */
function showAll(nodes: AdfNode[], inHeader = false): string {
  const out: AdfNode[] = [];
  for (const node of nodes) {
    const last = out.at(-1);
    if (node.type === "text" && last?.type === "text" && marksOf(node, inHeader).join() === marksOf(last, inHeader).join()) {
      out[out.length - 1] = { ...last, text: last.text! + node.text! };
    } else out.push(node);
  }
  return out.map(node => show(node, inHeader)).join(", ");
}

/** The first row of a table is bold already, so bold says nothing there. */
function marksOf(node: AdfNode, inHeader: boolean): string[] {
  const marks = (node.marks ?? []).filter(mark => !(inHeader && mark.type === "strong"));
  return marks.map(mark => (mark.type === "link" ? `link[${mark.attrs?.href}]` : mark.type)).sort();
}

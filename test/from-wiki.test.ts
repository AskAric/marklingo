import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import { adfToMarkdown, markdownToWiki, wikiToMarkdown } from "../src/index.ts";
import type { WarningKind } from "../src/index.ts";
import { seenInJira, seenInMarkdown } from "./jira.ts";
import type { Seen } from "./jira.ts";

function reads(name: string, wiki: string, markdown: string, ...kinds: WarningKind[]) {
  it(name, () => {
    const result = wikiToMarkdown(wiki);
    assert.equal(result.markdown, markdown);
    assert.deepEqual(result.warnings.map(w => w.kind), kinds);
  });
}

describe("comments as Jira stores them", () => {
  reads("formatting", "*a* _b_ -c- {{d}}", "**a** *b* ~~c~~ `d`");
  reads("our own spelling", "先{*}停止{*}写入，路径 C:\\\\tmp，参数 a\\_b", "先**停止**写入，路径 C:\\\ntmp，参数 a_b");
  reads("line breaks", "a\r\nb\r\n\r\nc", "a\\\nb\n\nc");
  reads("headings and rules", "h2. a\n\n----\n\nb", "## a\n\n---\n\nb");
  reads("lists", "# a\n#* b\n#* c\n# d", "1. a\n   - b\n   - c\n2. d");
  reads("tasks written by this library", "* ☑ a\n* ☐ b", "- [x] a\n- [ ] b");
  reads("a checkbox alone", "* ☑ ", "- ☑");
  reads("quote", "{quote}a\n\nb{quote}", "> a\n>\n> b");
  reads("code", "{code:sql}\nSELECT '*';\n{code}", "```sql\nSELECT '*';\n```");
  reads("links", "[a|https://e.com/x] https://e.com/y", "[a](https://e.com/x) <https://e.com/y>");
  reads("table", "||a||b||\n|c|d|", "| a | b |\n| - | - |\n| c | d |");
  reads("table without a header", "|a|b|", "|   |   |\n| - | - |\n| a | b |", "approximated");
  reads("blocks in a cell", "||a||\n|* b\n* c|", "| a          |\n| ---------- |\n| • b<br>• c |", "approximated");
  reads("a mention", "[~accountid:x1] hi", "@x1 hi", "approximated");
  reads("icons", "(/) (x) (!)", "✅ ❌ ⚠️");
  reads("an image", "!https://e.com/a.png!", "![](https://e.com/a.png)");
  reads("an attachment", "[^a.log]", "\\[a.log]", "unsupported");
  reads("a panel", "{panel}a{panel}", "> a", "approximated");
  reads("colour", "{color:red}a{color}", "a", "approximated");
  reads("text that only looks like Markdown", "1. a # b <b> ~~c~~", "1\\. a # b \\<b> \\~<sub>c</sub>\\~");
  reads("nothing", "", "");
  reads("bold that ends in an emoji", "{*}完成🚩{*}下一步", "**完成🚩**&#x4E0B;一步");
  reads("an emoji after bold", "{*}重点：{*}🚩", "**重点：**&#x1F6A9;");
  reads("one character between a line break and an emoji", "a\nb{*}🚩{*}", "a\\\n&#x62;**🚩**");
  reads("a relative address", "[a|/browse/X-1]", "a", "unsupported");
  reads("an unsafe address", "[a|javascript:x]", "\\[a|javascript:x]");
});

it("bold next to Chinese text shows in any GFM renderer", () => {
  const { markdown } = wikiToMarkdown("{*}重点：{*}内容");
  assert.deepEqual(seenInMarkdown(markdown), seenInJira("{*}重点：{*}内容"));
});

it("spaces inside formatting move out of it", () => {
  const strong = [{ type: "strong" }];
  const { markdown } = adfToMarkdown({ type: "doc", version: 1, content: [{ type: "paragraph", content: [{ type: "text", text: "a " , marks: strong }, { type: "text", text: "b" }] }] });
  assert.equal(markdown, "**a** b");
});

const WIKI = [
  "*", "_", "-", "{*}", "{_}", "{-}", "{{", "}}", "|", "||", "\\", "\\\\", "中", "文", "。", "，", "：", "a", "b", "x1", " ", " ", " ", "\n", "\n", "\n\n",
  "\n* ", "\n# ", "\n** ", "\n#* ", "\nh2. ", "\nbq. ", "{", "}", "[", "]", "[t|https://e.com/]", "https://e.com/x", "(", ")", ":", "!", "?", "--", "----",
  "+", "^", "~", "&lt;", "<br>", "<id>", "\n|| a || b ||\n| ", "\n| a | b |\n", "\n{code:sql}\n", "\n{code}\n", "\n{noformat}\n", "\n{quote}\n", ".", "/",
  "`", "```", "**", "~~", "#", "> ", "1. ", "- ", "&", "\"", "😀", "☑ ", ":)", "\u00a0", "!https://e.com/a.png!",
];
const MARKDOWN = [
  "**", "*", "_", "~~", "`", "|", "\\", "中", "文", "。", "，", "a", "b", " ", " ", "\n", "\n\n", "- ", "1. ", "2. ", "   ", "> ", "# ", "{", "}",
  "[t](https://e.com/)", "(", ")", "!", "-", "<br>", "\n\n| a | b |\n| - | - |\n| ", "\n```\n", "https://e.com/x", "<id>", "- [x] ",
];
const from = (parts: string[]) => fc.array(fc.constantFrom(...parts), { minLength: 1, maxLength: 14 }).map(picked => picked.join(""));

const ICON = /[🙂🙁😞😛😃😉👍👎✅❌ℹ⚠➕➖❓💡⭐🚩🏳\ufe0f]/u;
/** Icons are spelled differently on each side, and headers are bold in both. */
const comparable = (seen: Seen) =>
  seen
    .filter(({ char, where }) => where !== "emoji" && where !== "unexpected" && !ICON.test(char))
    .map(({ char, where }) => ({ char, where: where.startsWith("cell|") ? where.replace(/strong\+?/, "").replace(/\+$/, "") : where }));

it("Markdown shows what Jira shows, in any GFM renderer", async () => {
  await fc.assert(
    fc.property(fc.oneof(from(WIKI), from(MARKDOWN).map(markdown => markdownToWiki(markdown).wiki)), wiki => {
      const { markdown, warnings } = wikiToMarkdown(wiki);
      const inJira = comparable(seenInJira(wiki));
      const shown = comparable(seenInMarkdown(markdown, { asJira: false }));
      if (warnings.length === 0) assert.deepEqual(shown, inJira);
      else {
        const rest = shown.map(({ char }) => char)[Symbol.iterator]();
        for (const { char } of inJira) if (char !== "―") assert.ok(rest.some(other => other === char), markdown);
      }
    }),
    { seed: 20261223, numRuns: 8_000 },
  );
});

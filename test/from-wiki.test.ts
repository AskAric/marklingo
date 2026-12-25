import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as fc from "fast-check";
import { check } from "../src/adf/schema.ts";
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToAdf, wikiToMarkdown } from "../src/index.ts";
import type { AdfDocument, AdfNode, WarningKind } from "../src/index.ts";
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
  reads("signs that look like a checkbox", "* ☑ a\n* \\[x] b", "- ☑ a\n- \\[x] b");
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

describe("wiki markup in ADF", () => {
  const gives = (name: string, wiki: string, ...content: AdfNode[]) => it(name, () => assert.deepEqual(wikiToAdf(wiki), { adf: { type: "doc", version: 1, content }, warnings: [] }));
  const p = (...content: AdfNode[]) => ({ type: "paragraph", content });
  gives("a person, without what only wiki markup has before the id", "[~accountid:x1] [~bob]", p({ type: "mention", attrs: { id: "x1" } }, { type: "text", text: " " }, { type: "mention", attrs: { id: "bob" } }));
  gives("a link without an address", "[a|]", p({ type: "text", text: "a", marks: [{ type: "link", attrs: { href: "" } }] }));
  gives("an attachment, with the empty name that ADF asks for", "[^a.log]", { type: "mediaGroup", content: [{ type: "media", attrs: { type: "file", id: "a.log", collection: "" } }] });

  const adf = (node: AdfNode) => `{adf}${JSON.stringify(node)}{adf}`;
  const link = { type: "link", attrs: { href: "https://e.com/" } };
  const card = { type: "blockCard", attrs: { data: { url: "https://e.com/", name: "Note: a", icon: { url: "https://e.com/i" } } } };
  gives("a card with safe addresses in its data", adf(card), card);
  // Jira writes what wiki markup does not have as ADF. What ADF asks for has to stay there, also if it is empty.
  for (const node of [
    { type: "expand", content: [{ type: "nestedExpand", attrs: {}, content: [p({ type: "text", text: "a" })] }] },
    { type: "taskList", attrs: { localId: "" }, content: [{ type: "taskItem", attrs: { localId: "", state: "TODO" }, content: [{ type: "text", text: "a" }] }] },
  ]) gives(`the empty attributes that ADF asks for: ${JSON.stringify(node)}`, adf(node), node);

  // Atlassian's parser lets all of them pass.
  for (const wiki of [
    "[a|javascript:x//\u2028https://e.com]", "[a|javascript:x|smart-link]", "[a|java\tscript:x|smart-card]", '{adf}{"type":"taskList","attrs":{"localId":""},"content":[]}{adf}',
    // In the data of a card, wherever it is.
    ...["javascript:x", ["https://e.com/", "javascript:x"], { href: "javascript:x" }].map(url => adf({ type: "blockCard", attrs: { data: { url } } })),
    // Behind a link that is safe.
    adf(p({ type: "inlineCard", attrs: { url: "javascript:x" }, marks: [link] })),
    adf({ type: "mediaSingle", attrs: { layout: "center" }, content: [{ type: "media", attrs: { type: "external", url: "javascript:x" }, marks: [link] }] }),
    // Only the editor refuses this one, and nothing is compared here. Atlassian's validator lets it pass.
    adf(p({ type: "text", text: "a", marks: ["sub", "sup"].map(type => ({ type: "subsup", attrs: { type } })) })),
    // Attributes with a value that ADF does not have.
    ...[9, "x"].map(level => adf({ type: "heading", attrs: { level }, content: [{ type: "text", text: "a" }] })),
    adf({ type: "panel", attrs: { panelType: "x" }, content: [p({ type: "text", text: "a" })] }),
    adf({ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", attrs: { colspan: "x" }, content: [p({ type: "text", text: "a" })] }] }] }),
  ]) {
    it(`is text where it is not valid or not safe: ${JSON.stringify(wiki)}`, () => {
      const { adf, warnings } = wikiToAdf(`*b*\n${wiki}`);
      check(adf);
      assert.deepEqual(adf.content, [p({ type: "text", text: "*b*" }, { type: "hardBreak" }, { type: "text", text: wiki })]);
      assert.deepEqual(warnings.map(({ kind, source }) => [kind, source]), [["unsupported", `*b*\n${wiki}`]]);
    });
  }
});

describe("callers without types", () => {
  const p = { type: "paragraph", content: [{ type: "text", text: "a" }] };
  const document = (...content: unknown[]) => ({ type: "doc", version: 1, content }) as AdfDocument;
  const around: AdfNode = { type: "blockquote", content: [] };
  around.content!.push(p, around);

  for (const adf of [undefined, null, 5, "a", JSON.stringify(document(p)), [p], {}, p, { type: "doc", version: 1, content: "a" }]) {
    it(`no document: ${JSON.stringify(adf)}`, () => assert.throws(() => adfToMarkdown(adf as AdfDocument), { name: "TypeError", message: /^The ADF has to be a document / }));
  }
  for (const node of [null, "a", {}, { type: 5 }, { type: "text" }, { type: "text", text: 5 }, { ...p, attrs: "a" }, { ...p, content: "a" }, { ...p, marks: {} }, { type: "text", text: "a", marks: ["strong"] }]) {
    it(`no node: ${JSON.stringify(node)}`, () => assert.throws(() => adfToMarkdown(document({ type: "blockquote", content: [p, node] })), { name: "TypeError", message: `This is no node of ADF: ${JSON.stringify(node)}` }));
  }
  it("a node around itself", () => assert.throws(() => adfToMarkdown(document(around)), { name: "TypeError", message: /"blockquote" that is around itself/ }));
  it("one node in two places", () => assert.deepEqual(adfToMarkdown(document(p, p)), { markdown: "a\n\na", warnings: [] }));
  it("does not change what it gets", () => {
    const { adf } = markdownToAdf("# a\n\n- **b**\n  c\n\n> d\n\n| e |\n| - |\n| `f` |\n\n```\ng\r\nh\n```");
    const frozen = JSON.parse(JSON.stringify(adf), (_, value) => Object.freeze(value)) as AdfDocument;
    assert.deepEqual(adfToMarkdown(frozen), adfToMarkdown(adf));
  });
});

it("changing a result changes nothing else", () => {
  const markdown = "a\nb\nc **d** H<sub>2</sub>";
  const { adf } = markdownToAdf(markdown);
  const before = structuredClone(adf);
  const [, line, , , , bold, , low] = adf.content[0].content!;
  line.type = bold.marks![0].type = "x";
  low.marks![0].attrs!.type = "x";
  assert.deepEqual(adf.content[0].content![3], { type: "hardBreak" });
  assert.deepEqual(markdownToAdf(markdown).adf, before);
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

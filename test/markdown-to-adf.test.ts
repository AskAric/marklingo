import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { APPROXIMATED } from "../src/converter/reasons.ts";
import { markdownToAdf } from "../src/index.ts";
import type { AdfMark, AdfNode } from "../src/index.ts";
import { checkAdf, unsupportedIn, seenInAdf, seenInMarkdown } from "./jira.ts";

const doc = (...content: AdfNode[]) => ({ type: "doc" as const, version: 1 as const, content });
const p = (...content: AdfNode[]): AdfNode => ({ type: "paragraph", content });
const t = (text: string, ...marks: AdfMark[]): AdfNode => ({ type: "text", text, ...(marks.length > 0 && { marks }) });
const pre = (text: string): AdfNode => ({ type: "codeBlock", content: [t(text)] });
const quote = (...content: AdfNode[]): AdfNode => ({ type: "blockquote", content });
const list = (...items: AdfNode[][]): AdfNode => ({ type: "bulletList", content: items.map(content => ({ type: "listItem", content })) });
const image = (attrs: object): AdfNode => ({ type: "mediaSingle", attrs: { layout: "center" }, content: [{ type: "media", attrs: { type: "external", url: "https://e.com/i", ...attrs } }] });
const code = { type: "code" };
const sup = { type: "subsup", attrs: { type: "sup" } };
const link = { type: "link", attrs: { href: "https://e.com/" } };

/** Checks the exact ADF, that Jira accepts it, and that it says what the Markdown meant. */
function converts(name: string, markdown: string, ...content: AdfNode[]) {
  it(name, () => {
    const { adf, warnings } = markdownToAdf(markdown);
    assert.deepEqual(adf, doc(...content));
    assert.deepEqual(warnings, []);
    checkAdf(adf);
    assert.deepEqual(seenInAdf(adf), seenInMarkdown(markdown, { asJira: false }));
  });
}

/** Checks what is shown in the closest form there is, and what is said about it. */
function approximates(name: string, markdown: string, content: AdfNode[], ...approximated: [line: number, source: string, reason: keyof typeof APPROXIMATED][]) {
  it(name, () => {
    const { adf, warnings } = markdownToAdf(markdown);
    assert.deepEqual(adf, doc(...content));
    assert.deepEqual(warnings, approximated.map(([line, source, reason]) => ({ kind: "approximated", line, source, reason: APPROXIMATED[reason] })));
    checkAdf(adf);
    assert.deepEqual(seenInAdf(adf), seenInMarkdown(markdown, { asJira: false }));
  });
}

/** Checks what ADF cannot hold: only that part stands there as its Markdown, and it is reported. */
function reports(name: string, markdown: string, content: AdfNode[], ...unsupported: [line: number, source: string, reason: string][]) {
  it(name, () => {
    const result = markdownToAdf(markdown);
    assert.deepEqual(result.adf, doc(...content));
    assert.deepEqual(unsupportedIn(result), unsupported.map(([line, source, reason]) => ({ kind: "unsupported", line, source, reason: `Jira cannot show ${reason}` })));
    checkAdf(result.adf);
  });
}

describe("what ADF can hold", () => {
  converts("formatting, code in a link, and a list that starts late", "**重点**：见 [`a`](https://e.com/)\n\n3. x",
    p(t("重点", { type: "strong" }), t("：见 "), t("a", link, code)),
    { type: "orderedList", attrs: { order: 3 }, content: [{ type: "listItem", content: [p(t("x"))] }] });
  converts("what GFM does not read as bold", "**重点：**内容", p(t("**重点：**内容")));
  converts("a link on nothing but a bracket", "[\\[](https://e.com/) [[]](https://e.com/)", p(t("[", link), t(" "), t("[]", link)));
  converts("a link with nothing to see in it, which is no link", "a[](https://e.com/)b[ ](c.md)[<br>](https://e.com/)d", p(t("ab "), { type: "hardBreak" }, t("d")));
  converts("cells that the header does not have, which GFM leaves out", "| a |\n| - |\n| b | <host> |", { type: "table", content: [
    { type: "tableRow", content: [{ type: "tableHeader", content: [p(t("a"))] }] },
    { type: "tableRow", content: [{ type: "tableCell", content: [p(t("b"))] }] },
  ] });
  converts("a bare address with Chinese text, up to the next space", "见 https://e.com/a，然后[b] c", p(t("见 "), t("https://e.com/a，然后[b]", { type: "link", attrs: { href: "https://e.com/a，然后[b]" } }), t(" c")));
  converts("a backslash in an address", "[a](https://e.com/b\\c)", p(t("a", { type: "link", attrs: { href: "https://e.com/b%5Cc" } })));
  converts("line breaks", "a\nb", p(t("a"), { type: "hardBreak" }, t("b")));
  converts("an empty line at the start", "<br>a", p({ type: "hardBreak" }, t("a")));
  converts("line breaks in a heading and a link", "# a<br>[b<br>c](https://e.com/)", { type: "heading", attrs: { level: 1 }, content: [t("a"), { type: "hardBreak" }, t("b", link), { type: "hardBreak" }, t("c", link)] });
  converts("a list that goes on after code", "1. a\n\n```\nx\n```\n\n2. b",
    { type: "orderedList", content: [{ type: "listItem", content: [p(t("a"))] }] }, pre("x"),
    { type: "orderedList", attrs: { order: 2 }, content: [{ type: "listItem", content: [p(t("b"))] }] });
  converts("a comment, which shows nothing", "a\n\n<!-- x -->\n\nb", p(t("a")), p(t("b")));
  converts("a code block in a list", "- a\n  ```yaml\n  b: 1\n  ```", list([p(t("a")), { type: "codeBlock", attrs: { language: "yaml" }, content: [t("b: 1")] }]));
  converts("a pipe in a table", "| a\\|b |\n| - |\n| c |", { type: "table", content: [
    { type: "tableRow", content: [{ type: "tableHeader", content: [p(t("a|b"))] }] },
    { type: "tableRow", content: [{ type: "tableCell", content: [p(t("c"))] }] },
  ] });
  converts("an image", "a\n![x](https://e.com/i)\nb", p(t("a")), image({ alt: "x" }), p(t("b")));
  converts("a language as it is written", "```bash\nls\n```", { type: "codeBlock", attrs: { language: "bash" }, content: [t("ls")] });
  converts("an image in an item, without a description", "- ![](https://e.com/i)", list([image({})]));
  converts("HTML that is formatting", "a<sup>-[1](https://e.com/)</sup>", p(t("a"), t("-", sup), t("1", link, sup)));
  converts("underline", "<u>a **b**</u>", p(t("a ", { type: "underline" }), t("b", { type: "strong" }, { type: "underline" })));
  converts("an empty item", "- ", list([p()]));
  for (const markdown of ["", " \n\n ", "<br>", ">"]) converts(`nothing, from ${JSON.stringify(markdown)}`, markdown, p());
});

describe("what ADF cannot hold", () => {
  reports("a heading in a quote", "> # h\n>\n> a", [quote(p(t("# h")), p(t("a")))], [1, "# h", "this heading in a quote"]);
  reports("a quote in a quote", "> a\n>\n> > b", [quote(p(t("a")), p(t("> b")))], [3, "> b", "a quote in a quote"]);
  reports("a quote in a list", "- a\n\n  > b", [list([p(t("a")), p(t("> b"))])], [3, "> b", "a quote in a list"]);
  reports("a table in a numbered list", "1. a\n\n   | b |\n   | - |\n2. c", [
    { type: "orderedList", content: [{ type: "listItem", content: [p(t("a")), p(t("| b |"), { type: "hardBreak" }, t("| - |"))] }, { type: "listItem", content: [p(t("c"))] }] },
  ], [3, "| b |\n| - |", "a table in a list"]);
  reports("a rule in a quote", "> a\n>\n> ---\n>\n> b", [quote(p(t("a")), p(t("---")), p(t("b")))], [3, "---", "a rule in a quote"]);
  reports("an unsafe address", "see [a](javascript:x)", [p(t("see [a](javascript:x)"))], [1, "[a](javascript:x)", "this link"]);
  reports("an image in a heading", "# ![x](https://e.com/)", [{ type: "heading", attrs: { level: 1 }, content: [t("![x](https://e.com/)")] }], [1, "![x](https://e.com/)", "an image in a heading"]);
  reports("code up high, also in a link", "a<sup>[`1`](https://e.com/)</sup>", [p(t("a"), t("`1`", link, sup))], [1, "`1`", "this code in superscript"]);
  reports("HTML", "a\n\n<table></table>", [p(t("a")), p(t("<table></table>"))], [3, "<table></table>", "HTML"]);
  it("leaves the blocks around it alone", () => {
    assert.deepEqual(markdownToAdf("# a\n\n> # b\n\nc").adf, doc({ type: "heading", attrs: { level: 1 }, content: [t("a")] }, quote(p(t("# b"))), p(t("c"))));
  });
});

describe("what ADF holds in another form", () => {
  approximates("the title of a link", "[a](https://e.com/ \"b\")", [p(t("a", link))], [1, "[a](https://e.com/ \"b\")", "title"]);
  approximates("the title of an image", "![x](https://e.com/i \"b\")", [image({ alt: "x" })], [1, "![x](https://e.com/i \"b\")", "title"]);
  approximates("bold code", "**`a`**", [p(t("a", code))], [1, "`a`", "codeFormat"]);
  approximates("bold code in a link", "**[`a` b](https://e.com/)**", [p(t("a", link, code), t(" b", link, { type: "strong" }))], [1, "`a`", "codeFormat"]);
  approximates("an image in a line", "a\n![x](https://e.com/i) b", [p(t("a")), image({ alt: "x" }), p(t("b"))], [1, "a\n![x](https://e.com/i) b", "imageLine"]);
  approximates("a checkbox", "- [x] a", [list([p(t("☑ a"))])], [1, "- [x] a", "checkbox"]);
  approximates("columns that are not on the left", "| a |\n| -: |", [{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableHeader", content: [p(t("a"))] }] }] }], [1, "| a |\n| -: |", "alignment"]);
});

it("can join lines, as GFM documents do", () => {
  assert.deepEqual(markdownToAdf("a\nb", { newline: "space" }).adf, doc(p(t("a b"))));
});

it("shows blocks nested deeper than the stack as code", () => {
  const markdown = `${">".repeat(5000)}a`;
  const { adf, warnings } = markdownToAdf(markdown);
  assert.deepEqual(adf, doc(pre(markdown)));
  assert.deepEqual(warnings.map(({ kind }) => kind), ["unsupported"]);
});

it("keeps many differences fast", () => {
  const started = performance.now();
  for (const part of ["| a |\n| -: |\n| b |\n\n", "- [x] a\n"]) assert.ok(markdownToAdf(part.repeat(300)).warnings.length > 0);
  assert.ok(performance.now() - started < 10_000);
});

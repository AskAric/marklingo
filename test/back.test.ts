// How each part of a document from Jira is spelled in Markdown, and what is reported.
// That everything else keeps its meaning is what verify/back.ts checks.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adfToMarkdown, wikiToMarkdown } from "../src/index.ts";
import type { AdfDocument, AdfMark, AdfNode, Warning } from "../src/index.ts";
import { SLOWER } from "./time.ts";

const n = (type: string, attrs: Record<string, unknown> = {}, ...content: AdfNode[]): AdfNode => ({ type, attrs, content });
const p = (...content: AdfNode[]) => n("paragraph", {}, ...content);
const t = (text: string, ...marks: (string | AdfMark)[]): AdfNode => ({ type: "text", text, marks: marks.map(mark => (typeof mark === "string" ? { type: mark } : mark)) });
const br = n("hardBreak");
const link = (href: string): AdfMark => ({ type: "link", attrs: { href } });
const li = (...content: AdfNode[]) => n("listItem", {}, ...content);
const td = (...content: AdfNode[]) => n("tableCell", {}, ...content);
const th = (...content: AdfNode[]) => n("tableHeader", {}, ...content);
/** Each list is a row. */
const table = (...rows: AdfNode[][]) => n("table", {}, ...rows.map(cells => n("tableRow", {}, ...cells)));
const image = (attrs: Record<string, unknown> = {}, ...marks: AdfMark[]): AdfNode => ({ ...n("media", { type: "external", url: "https://e.com/i", ...attrs }), marks });

/** `warnings` are written as "kind, source: reason". */
function becomes(name: string, nodes: AdfNode | AdfNode[], markdown: string, ...warnings: string[]) {
  it(name, () => {
    const result = adfToMarkdown({ type: "doc", version: 1, content: [nodes].flat() });
    assert.equal(result.markdown, markdown);
    assert.deepEqual(result.warnings.map(({ kind, source, reason }) => `${kind}, ${source}: ${reason}`), warnings);
  });
}

describe("blocks", () => {
  becomes("tasks", n("taskList", {}, n("taskItem", { state: "DONE" }, t("a")), n("taskList", {}, n("taskItem", { state: "TODO" }, t("b"))), n("taskItem", { state: "TODO" }, t("c", "strong"))), "- [x] a\n  - [ ] b\n- [ ] **c**");
  becomes("a task below one without text", n("bulletList", {}, li(n("taskList", {}, n("taskItem", { state: "TODO" }), n("taskList", {}, n("taskItem", { state: "DONE" }, t("a")))))), "- - \\[ ]\n    - [x] a", "approximated, : Markdown cannot show a checkbox without a text");
  becomes("a task without text", n("taskList", {}, n("taskItem", { state: "DONE" })), "- \\[x]", "approximated, : Markdown cannot show a checkbox without a text");
  const open = (...content: AdfNode[]) => n("taskList", {}, n("taskItem", { state: "TODO" }, ...content));
  becomes("a task in a quote, where GitHub knows none", n("blockquote", {}, open(t("a"))), "> - \\[ ] a", "approximated, a: Markdown cannot show a checkbox at this place");
  becomes("a task in a panel", n("panel", { panelType: "info" }, open(t("a"))), "> - \\[ ] a", "approximated, a: Markdown cannot show a panel", "approximated, a: Markdown cannot show a checkbox at this place");
  becomes("a checkbox in a quote, which is only a sign in Jira as well", n("blockquote", {}, n("bulletList", {}, li(p(t("☑ a"))))), "> - ☑ a");
  becomes("a task right at the start of an item", n("bulletList", {}, li(open(t("a")))), "- - \\[ ] a", "approximated, a: Markdown cannot show a checkbox at this place");
  becomes("an open task with [x] in its line, which GitHub takes for done", open(t("a [x]")), "- \\[ ] a \\[x]", "approximated, a [x]: Markdown cannot show a checkbox at this place");
  becomes("an open task with a link that is only x", open(t("x", link("https://e.com/"))), "- \\[ ] [x](https://e.com/)", "approximated, x: Markdown cannot show a checkbox at this place");
  becomes("a done task with [x] in its line", n("taskList", {}, n("taskItem", { state: "DONE" }, t("a [x]"))), "- [x] a \\[x]");
  becomes("a checkbox with nothing next to it", n("bulletList", {}, li(p(t("☑ "), br, t("a")))), "- ☑\\\n  a");
  becomes("decisions", n("decisionList", {}, n("decisionItem", {}, t("a")), n("decisionItem", {}, t("b"))), "- a\n- b", "approximated, a\nb: Markdown cannot show decisions");
  becomes("a panel", n("panel", { panelType: "info" }, p(t("a"))), "> a", "approximated, a: Markdown cannot show a panel");
  becomes("the title of an expand", n("expand", { title: "T" }, n("rule"), n("blockCard", { url: "https://e.com/" })), "T\n\n---\n\n<https://e.com/>", "approximated, T\nhttps://e.com/: Markdown cannot show a collapsed section", "approximated, https://e.com/: Markdown cannot show a card");
  becomes("an unknown block", n("new", { title: "T", text: "a" }, n("newer", {}, t("b", "strong"), t("c"))), "T a\n\n**b**c", "unsupported, T a\nbc: Markdown cannot show \"new\"", "unsupported, bc: Markdown cannot show \"newer\"");
  becomes("text outside of a paragraph", [t("a"), li(t("b"))], "a\n\nb", "unsupported, b: Markdown cannot show \"listItem\"");
  becomes("an empty line at the start, and one at the end, which nobody sees", p(br, t("a"), br), "\\\na");
  becomes("an empty line at the start of a cell", table([th(p(br, t("a")))]), "| <br>a |\n| ----- |");
  becomes("a line break in a heading", n("heading", { level: 3 }, t("a"), br, t("b")), "### a<br>b");
  becomes("a table below a quote in a list", n("bulletList", {}, li(n("blockquote", {}, p(t("a"))), table([th(p(t("b")))]))), "- > a\n\n  | b |\n  | - |");
  becomes("a list that starts at 3", n("orderedList", { order: 3 }, li(p(t("a"))), li(p(t("b")))), "3. a\n4. b");
  becomes("a list with a number too long for Markdown", n("orderedList", { order: 1234567890 }, li(p(t("a")))), "1. a", "approximated, a: Markdown cannot show a list that starts at so high a number");
  becomes("marks and attributes of a block", { ...n("paragraph", { localId: "1", future: 1 }, t("a")), marks: [{ type: "alignment", attrs: { align: "center" } }] }, "a", "approximated, a: Markdown cannot show the alignment of a paragraph", "approximated, a: Markdown cannot show \"paragraph future\"");
  becomes("wide spaces at the start of a paragraph", p(t(" \u3000\u3000中 ")), "\u3000\u3000中");
});

describe("lines", () => {
  becomes("marks that Markdown does not have", p(t("a", "underline", { type: "textColor", attrs: { color: "#ff0000" } }, "strong"), t("2", { type: "subsup", attrs: { type: "sub" } })), "**<u>a</u>**<sub>2</sub>", "approximated, a: Markdown cannot show the colour of a text");
  becomes("the color that all text has", p(t("*", { type: "textColor", attrs: { color: "#172B4D" } })), "\\*");
  becomes("code with a space of another look", p(t("a", "code"), t(" ", "code", "strong"), t("b", "code"), t(" "), t(" ", "code")), "`a b`");
  becomes("the longest run around the others", p(t("a ", "strong", "em"), t("b", "em")), "*__a__ b*");
  becomes("bold text next to an emoji", p(t("a"), t("😀", "strong"), t("bc_😀 _😀")), "&#x61;**😀**&#x62;c&#x5F;😀 \\_😀");
  becomes("underline and raised text", p(t("a", "underline"), t("b", "underline", "em"), br, t("</u>", "underline"), t("x", { type: "subsup", attrs: { type: "sup" } }, link("https://e.com/"))), "<u>a*b*</u>\\\n<u>\\</u></u>[<sup>x</sup>](https://e.com/)");
  // GFM takes "→" and "✅" for letters, CommonMark 0.31 for signs. A reference is a sign for both.
  becomes("bold text next to a symbol", p(t("重点：", "strong"), t("→ "), t("a.", "strong"), t("✅ "), t("→b", "strong"), t("c "), t("✅", "strong"), t("→ "), t("a", "strong"), t("✅")), "**重点：**&#x2192; **a.**&#x2705; **→b**c **✅**→ **a**✅");
  becomes("strikethrough next to text that is bold and italic", p(t("a", "strike", "em"), t("b", "em", "strong")), "*~~&#x61;~~__b__*");
  becomes("italic, bold and then a symbol", p(t("a", "strike", "em"), t("b", "strong"), t("→")), "*~~a~~*__b__&#x2192;");
  becomes("bold code", p(t("a", "code", "strong"), t(" b", "code")), "**`a`**` b`");
  becomes("a mention", p(n("mention", { id: "accountid:x1" }), n("mention", { id: "x2", text: "@张三" })), "@x1@张三", "approximated, @x1: Markdown cannot show a mention", "approximated, @张三: Markdown cannot show a mention");
  becomes("a date and a status", p(n("date", { timestamp: "1766534400000" }), t(" "), n("status", { text: "DONE" })), "2025-12-24 DONE", "approximated, 2025-12-24: Markdown cannot show a date", "approximated, DONE: Markdown cannot show a status");
  becomes("cards", p(n("inlineCard", { url: "https://e.com/" }), t(" "), n("inlineCard", { data: { url: "https://e.com/2", name: "N" } }), t(" "), n("inlineCard", { url: "/browse/X-1" })), "<https://e.com/> [N](https://e.com/2) /browse/X-1", "approximated, https://e.com/: Markdown cannot show a card", "approximated, N: Markdown cannot show a card", "approximated, /browse/X-1: Markdown cannot show a card", "unsupported, /browse/X-1: Markdown cannot show a link without a full address");
  becomes("an unknown part of a line", p(t("a "), n("new", { text: "b" }, t("c", "strong"))), "a b**c**", "unsupported, b\nc: Markdown cannot show \"new\"");
  becomes("text that would be HTML", p(t("<host> <b>a</b> <!-- b -->")), "\\<host> \\<b>a\\</b> \\<!-- b -->");
  becomes("the title of a link", p(t("a", { type: "link", attrs: { href: "https://e.com/", title: "T" } })), "[a](https://e.com/)", "approximated, a: This library leaves out the title of a link or image");
  const icons = { check_mark: "✅", cross_mark: "❌", info: "ℹ️", plus: "➕", minus: "➖", question: "❓", warning: "⚠️", flag_on: "🚩", flag_off: "🏳️", light_bulb_on: "💡", yellow_star: "⭐" };
  for (const [name, icon] of Object.entries(icons)) becomes(`the icon ${name}`, p(n("emoji", { shortName: `:${name}:`, text: `:${name}:` })), icon);
  becomes("icons of another color, and without an emoji", p(n("emoji", { shortName: ":red_star:" }), n("emoji", { shortName: ":light_bulb_off:" }), n("emoji", { shortName: ":bufo:", id: "1" })), "⭐💡:bufo:", "approximated, :red_star:: Markdown cannot show the colour of this icon", "approximated, :light_bulb_off:: Markdown cannot show the colour of this icon", "unsupported, :bufo:: Markdown cannot show this icon");
  becomes("an icon with a name that every object has", p(n("emoji", { shortName: "constructor", text: "😀" })), "😀");
});

describe("addresses that are only text in Jira", () => {
  becomes("end before Chinese text", p(t("见 https://e.com/a，然后https://e.com/b。")), "见 <https://e.com/a>，然后https\\://e.com/b。", "approximated, https://e.com/a: Markdown makes a link of this address");
  becomes("next to each other", p(t("a@b.co---mailto:a@b.co")), "<a@b.co---mailto>:<a@b.co>", "approximated, a@b.co---mailto: Markdown makes a link of this address", "approximated, a@b.co: Markdown makes a link of this address");
  becomes("of mail that Markdown has no short form for", p(t("a@b_c.co "), t("a@d_e.co", link("mailto:a@d_e.co"))), "[a@b_c.co](mailto:a@b_c.co) [a@d_e.co](mailto:a@d_e.co)", "approximated, a@b_c.co: Markdown makes a link of this address");
  becomes("of mail between < and >, in the text of another link", p(t("<1a@b.co>", link("https://e.com/")), t(" "), t("<a@b.co>", link("https://e.com/"))), "[\\<1a@b.co>](https://e.com/) [\\<a@b.co>](https://e.com/)");
  becomes("without a scheme, and of mail", p(t("www.e.com，a@b.co，c")), "[www.e.com](http://www.e.com)，<a@b.co>，c", "approximated, www.e.com: Markdown makes a link of this address", "approximated, a@b.co: Markdown makes a link of this address");
  becomes("stay text where no renderer links them", p(t("http://localhost:4000/a")), "http\\://localhost:4000/a");
  becomes("are links already", p(t("https://e.com/a", link("https://e.com/a")), t("，然后")), "<https://e.com/a>，然后");
});

describe("images and files", () => {
  const single = (attrs: Record<string, unknown>, ...content: AdfNode[]) => n("mediaSingle", attrs, ...content);
  becomes("an image with a link", single({ layout: "center" }, image({ alt: "a" }, link("https://e.com/"))), "[![a](https://e.com/i)](https://e.com/)");
  becomes("a link around an image", { ...single({ layout: "center" }, image()), marks: [link("https://e.com/")] }, "[![](https://e.com/i)](https://e.com/)");
  becomes("the size of an image", single({ layout: "wrap-left", width: 50 }, image({ width: 300, height: 183 })), "![](https://e.com/i)", "approximated, https://e.com/i: Markdown cannot show the place of an image", "approximated, https://e.com/i: Markdown cannot show the size of an image");
  becomes("a caption", single({}, image(), n("caption", {}, t("a", "em"))), "![](https://e.com/i)\n\n*a*", "approximated, a: Markdown cannot show a caption");
  becomes("several images", n("mediaGroup", {}, image(), image({ url: "https://e.com/2" })), "![](https://e.com/i)\n\n![](https://e.com/2)");
  becomes("an image that is not on the web", single({}, image({ url: "javascript:x", alt: "a" })), "\\[a]", "unsupported, a: Markdown cannot show an attached file");
  becomes("files", [n("mediaGroup", {}, n("media", { id: "1", alt: "a.log" }), n("media", { id: "2" })), p(n("mediaInline", { id: "3", alt: "b.log" }), t("c"))], "\\[a.log] \\[2]\n\n\\[b.log] c", "unsupported, a.log: Markdown cannot show an attached file", "unsupported, 2: Markdown cannot show an attached file", "unsupported, b.log: Markdown cannot show an attached file");
});

describe("tables", () => {
  becomes("without a header", table([td(p(t("a")))]), "|   |\n| - |\n| a |", "approximated, a: Markdown cannot show a table without a header");
  becomes("headers in the first column", table([th(), th(p(t("a")))], [th(p(t("b"), br, t("c"))), td(p(t("d")))]), "|                | a |\n| -------------- | - |\n| **b**<br>**c** | d |", "approximated, b c: Markdown cannot show a header outside of the first row");
  becomes("a cell in the header row", table([th(p(t("a", "strong"))), td(p(t("b")))]), "| a | b |\n| - | - |", "approximated, b: Markdown cannot show an ordinary cell in the first row");
  becomes("merged cells", table([n("tableHeader", { colspan: 2 }, p(t("a")))], [n("tableCell", { rowspan: 2 }, p(t("b"))), td(p(t("c")))], [td(p(t("d")))]), "| a |   |\n| - | - |\n| b | c |\n|   | d |", "approximated, a: Markdown cannot show merged cells", "approximated, b: Markdown cannot show merged cells");
  for (const span of ["x", -2, 0, 1.5]) {
    becomes(`a cell that is ${JSON.stringify(span)} wide and high, which is one cell`, table([n("tableHeader", { colspan: span, rowspan: span }, p(t("a"))), th(p(t("b")))], [td(p(t("c"))), td(p(t("d")))]), "| a | b |\n| - | - |\n| c | d |", "approximated, a: Markdown cannot show merged cells");
  }
  becomes("numbers, widths and colors", { ...table([n("tableHeader", { colwidth: [90], background: "#ffffff" }, p(t("a")))]), attrs: { isNumberColumnEnabled: true, layout: "default" } }, "| a |\n| - |", "approximated, a: Markdown cannot show the numbers of the rows", "approximated, a: Markdown cannot show the width of a column", "approximated, a: Markdown cannot show the colour of a cell");
  becomes("paragraphs in a cell", table([th(p(t("a")), p(t("b"), br, br, t("c")))]), "| a<br><br>b<br><br>c |\n| ------------------- |");
  becomes("lists in a cell", table([th(p(t("a")), n("orderedList", { order: 2 }, li(p(t("b"))), li(p(t("c")), n("bulletList", {}, li(p(t("d"))))))), th(n("taskList", {}, n("taskItem", { state: "DONE" }, t("e"))))]), "| a<br>2. b<br>3. c<br>• d | • \\[x] e |\n| ------------------------ | -------- |", "approximated, b\nc\nd: Markdown cannot show a list in a table", "approximated, d: Markdown cannot show a list in a table", "approximated, e: Markdown cannot show a list in a table");
  becomes("other blocks in a cell", table([th(n("codeBlock", {}, t("a\n\nb")), n("panel", { panelType: "note" }, p(t("c"))), n("rule"), table([td(p(t("d"))), td(p(t("e")))]))]), "| `a`<br><br>`b`<br>c<br>d<br>e |\n| ----------------------------- |", "approximated, c: Markdown cannot show a panel", "approximated, a b: Markdown cannot show a code block in a table", "approximated, c: Markdown cannot show a quote in a table", "unsupported, : Markdown cannot show a rule in a table", "approximated, d\ne: Markdown cannot show a table in a table");
  becomes("code with a backslash before a bar", table([th(p(t("a\\|b", "code"), t(" "), t("c|d", "code")))]), "| a\\\\\\|b `c\\|d` |\n| ------------- |", "approximated, a\\|b: Markdown cannot show \\| in code in a table");
  becomes("a backslash and a bar in two pieces of code next to each other", table([th(p(t("a\\", "code"), t("|b", "code", "strong")))]), "| a\\\\\\|b |\n| ------ |", "approximated, a\\|b: Markdown cannot show \\| in code in a table");
  becomes("a bar in an address", table([th(p(t("https://e.com/a|b", link("https://e.com/a|b"))))]), "| [https://e.com/a\\|b](https://e.com/a%7Cb) |\n| ----------------------------------------- |");
});

describe("line ends of every kind", () => {
  becomes("in code", { type: "codeBlock", attrs: {}, content: [t("a\r\nb\rc")] }, "```\na\nb\nc\n```");
  becomes("in a line of text, where they are spaces", p(t("a \r\n b\rc")), "a b c");
  becomes("in the description of an image", n("mediaSingle", {}, image({ alt: "a\r\nb" })), "![a\nb](https://e.com/i)");
});

describe("a `&` in an address", () => {
  becomes("after a sign that would make it an image", p(t("!"), t("http://e.co&p;1", link("http://e.co&p;1"))), "\\![http://e.co\\&p;1](http://e.co&amp;p;1)");
  becomes("at the end, where it belongs to the address", p(t("https://e.com/a?b&")), "<https://e.com/a?b&>", "approximated, https://e.com/a?b&: Markdown makes a link of this address");
  becomes("in what looks like an entity, spelled so that every renderer reads it", p(t("a", link("https://e.com/?a&lt;b"))), "[a](https://e.com/?a&amp;lt;b)");
});

it("a header with an image, a line break and a text", () => {
  assert.equal(wikiToMarkdown("||!https://e.com/i!\\\\a|").markdown, "| ![](https://e.com/i)<br><br><br>a |\n| --------------------------------- |");
});

it("wiki markup that says the size of an image", () => {
  assert.deepEqual(wikiToMarkdown("!https://e.com/i|width=300!"), { markdown: "![](https://e.com/i)", warnings: [{ kind: "approximated", source: "https://e.com/i", reason: "Markdown cannot show the size of an image" }] });
});

it("two lists that start with a rule stay two", () => {
  const list = n("bulletList", {}, li(n("rule")), li(p(t("a"))));
  assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [n("rule"), list, list] }), { markdown: "---\n\n- ___\n- a\n\n* ___\n* a", warnings: [] });
});

it("empty lists in each other below a list are no rule", () => {
  const list = (...content: AdfNode[]) => n("bulletList", {}, li(...content));
  assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [list(p(t("a"))), list(list(list(p())))] }), { markdown: "- a\n\n* - *", warnings: [] });
});

it("a task with paragraphs in it", () => {
  const task = (...content: AdfNode[]) => ({ type: "doc" as const, version: 1 as const, content: [n("taskList", {}, n("blockTaskItem", { state: "DONE" }, ...content))] });
  assert.deepEqual(adfToMarkdown(task(p(t("a")), p(t("b")))), { markdown: "- [x] a\n\n  b", warnings: [] });
  assert.deepEqual(adfToMarkdown(task(p())).warnings, [{ kind: "approximated", source: "", reason: "Markdown cannot show a checkbox without a text" }]);
});

it("tasks with nothing in them that Markdown has a text for", () => {
  const extension = n("extension", { extensionType: "a", extensionKey: "b" });
  const { markdown } = adfToMarkdown({ type: "doc", version: 1, content: [n("taskList", {}, n("blockTaskItem", { state: "DONE" }, extension), n("taskItem", { state: "TODO" }, n("placeholder", { text: "" })))] });
  assert.equal(markdown, "- \\[x]\n- \\[ ]");
});

it("a task that starts with a macro, and one with small text", () => {
  const extension = n("extension", { extensionType: "a", extensionKey: "b", text: "c" });
  const small = { ...p(t("d")), marks: [{ type: "fontSize", attrs: { fontSize: "small" } }] };
  const { markdown, warnings } = adfToMarkdown({ type: "doc", version: 1, content: [n("taskList", {}, n("blockTaskItem", { state: "DONE" }, extension, p(t("e", "strong"))), n("blockTaskItem", { state: "TODO" }, small), n("blockTaskItem", { state: "DONE" }, { type: "paragraph" }))] });
  assert.equal(markdown, "- [x] c\n\n  **e**\n- [ ] d\n- \\[x]");
  assert.deepEqual(warnings.map(({ reason }) => reason), ["Markdown cannot show a macro", "Markdown cannot show the size of a text", "Markdown cannot show a checkbox without a text"]);
});

it("marks that nobody sees", () => {
  const marks = [{ type: "dataConsumer", attrs: { sources: ["1"] } }, { type: "fragment", attrs: { localId: "1" } }];
  assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [{ ...table([th(p(t("a")))]), marks }, n("mediaSingle", {}, image({}, ...marks))] }), { markdown: "| a |\n| - |\n\n![](https://e.com/i)", warnings: [] });
});

it("what is null or not there at all", () => {
  const bare = { type: "paragraph", attrs: null, marks: null, content: [{ type: "text", text: "a", marks: null }, { type: "mention" }] };
  const convert = (adf: unknown) => adfToMarkdown(adf as AdfDocument);
  assert.equal(convert({ type: "doc", version: 1, content: [bare, { type: "table", content: null }, { type: "mediaSingle" }] }).markdown.split("\n")[0], "a@");
  assert.deepEqual(convert({ type: "doc", version: 1 }), { markdown: "", warnings: [] });
  assert.deepEqual(convert({ type: "doc", version: 1, content: null }), { markdown: "", warnings: [] });
});

it("what a document only has for programs", () => {
  const item = { type: "listItem", attrs: { __isDone: true } };
  assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [n("bulletList", {}, item, n("listItem", {}, p(t("a"))))] }), { markdown: "-\n- a", warnings: [] });
});

it("a table with a short header row", () => assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [table([th(p(t("a")))], [td(p(t("b"))), td(p(t("c")))])] }), { markdown: "| a |   |\n| - | - |\n| b | c |", warnings: [] }));
it("a table with an empty row", () => assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [table([th(p(t("a")))], [])] }), { markdown: "| a |\n| - |\n|   |", warnings: [] }));

describe("a table with very many empty cells comes as its text", () => {
  const large = "Markdown cannot show a table with this many empty cells";
  const reasons = ({ warnings }: { warnings: Warning[] }) => warnings.map(({ reason }) => reason);
  const wide = (width: number) => ({ type: "tableHeader", attrs: { colspan: width }, content: [p(t("a"))] });
  it("a merged cell", () => {
    const result = adfToMarkdown({ type: "doc", version: 1, content: [table([wide(1e9)])] });
    assert.equal(result.markdown, "a");
    assert.deepEqual(reasons(result), ["Markdown cannot show merged cells", large]);
  });
  it("a merged cell over other rows", () => assert.equal(adfToMarkdown({ type: "doc", version: 1, content: [table([wide(1000)], ...Array.from({ length: 40 }, () => [td(p())]))] }).markdown, "a"));
  it("short rows in wiki markup", () => {
    const result = wikiToMarkdown(`${"||b".repeat(1000)}||\n${"|c|\n".repeat(1000)}`);
    assert.equal(result.markdown.replaceAll("\n\n", ""), "b".repeat(1000) + "c".repeat(1000));
    assert.deepEqual(reasons(result), [large]);
  });
  // With one of these, the empty cells could not be counted, and a comment of 3,000 characters took all memory.
  for (const colspan of ["x", -1e12]) {
    it(`a merged cell after one that is ${JSON.stringify(colspan)} wide`, () => {
      const result = adfToMarkdown({ type: "doc", version: 1, content: [table([n("tableHeader", { colspan }, p(t("b")))], [wide(1e9)])] });
      assert.equal(result.markdown, "b\n\na");
      assert.equal(reasons(result).at(-1), large);
    });
  }
  it("just not too many", () => assert.deepEqual(reasons(adfToMarkdown({ type: "doc", version: 1, content: [table([wide(0x8001)])] })), ["Markdown cannot show merged cells"]));
});

it("tasks nested 100 deep do not take long", () => {
  const task = n("taskItem", { state: "DONE" }, t("a"));
  let list = n("taskList", {}, task);
  for (let i = 1; i < 100; i++) list = n("taskList", {}, task, list);
  const start = performance.now();
  const { markdown, warnings } = adfToMarkdown({ type: "doc", version: 1, content: [list] });
  assert.ok(performance.now() - start < 3_000 * SLOWER);
  assert.deepEqual([markdown.match(/- \[x\] a/g)?.length, warnings], [100, []]);
});

it("30,000 spaces do not take long", () => {
  const start = performance.now();
  adfToMarkdown({ type: "doc", version: 1, content: [p(t(" ".repeat(30_000))), p(t(`a${" ".repeat(30_000)}b`))] });
  assert.ok(performance.now() - start < 1_500 * SLOWER);
});

it("a link in wiki markup that leads nowhere", () => {
  assert.deepEqual(wikiToMarkdown("[a|]b"), { markdown: "ab", warnings: [{ kind: "unsupported", source: "a", reason: "Markdown cannot show a link without a full address" }] });
});

it("lists nested thousands deep are kept as text, with a warning", () => {
  let node: AdfNode = { type: "paragraph", content: [{ type: "text", text: "a *b*" }] };
  for (let i = 0; i < 5_000; i++) node = { type: "bulletList", content: [{ type: "listItem", content: [node] }] };
  assert.deepEqual(adfToMarkdown({ type: "doc", version: 1, content: [node] }), { markdown: "a \\*b\\*", warnings: [{ kind: "unsupported", source: "a *b*", reason: "Markdown cannot show blocks nested this deep" }] });
});

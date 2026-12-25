import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { List } from "mdast";
import { isLinkable } from "../src/adf/adf.ts";
import { APPROXIMATED } from "../src/converter/reasons.ts";
import { parseMarkdown } from "../src/gfm/parse.ts";
import { resolve } from "../src/gfm/resolve.ts";
import { markdownToAdf, markdownToWiki, wikiToMarkdown } from "../src/index.ts";
import { keepsText } from "../verify/text.ts";
import { unsupportedIn, readWiki, seenInJira, seenInMarkdown, textOf, withoutLooksOfSymbols } from "./jira.ts";
import { SLOWER } from "./time.ts";

/** Checks the exact wiki markup, and that Jira reads it as the Markdown meant. */
function converts(name: string, markdown: string, wiki: string) {
  it(name, () => {
    assert.deepEqual(markdownToWiki(markdown), { wiki, warnings: [] });
    assert.deepEqual(seenInJira(wiki), seenInMarkdown(markdown));
  });
}

type Approximated = [line: number, source: string, reason: keyof typeof APPROXIMATED];

/** Checks what is shown in the closest form there is, and what is said about it. */
function approximates(name: string, markdown: string, wiki: string, ...approximated: Approximated[]) {
  it(name, () => {
    assert.deepEqual(markdownToWiki(markdown), { wiki, warnings: approximated.map(([line, source, reason]) => ({ kind: "approximated", line, source, reason: APPROXIMATED[reason] })) });
    assert.deepEqual(withoutLooksOfSymbols(seenInJira(wiki)), withoutLooksOfSymbols(seenInMarkdown(markdown)));
  });
}

/** Checks what wiki markup cannot hold: it is reported, and Jira shows its Markdown. */
function reports(name: string, markdown: string, wiki: string, ...unsupported: [line: number, source: string, reason: string][]) {
  it(name, () => {
    const result = markdownToWiki(markdown);
    assert.equal(result.wiki, wiki);
    assert.deepEqual(unsupportedIn(result), unsupported.map(([line, source, reason]) => ({ kind: "unsupported", line, source, reason: `Jira cannot show ${reason}` })));
    assert.ok(keepsText(parseMarkdown(markdown), [readWiki(wiki)]));
  });
}

describe("formatting", () => {
  converts("bold between spaces", "a **b** c", "a *b* c");
  converts("bold inside Chinese text", "这是**重点**内容", "这是{*}重点{*}内容");
  converts("bold ending in Chinese punctuation, before a space", "**重点：** 内容", "*重点：* 内容");
  converts("what GFM does not read as bold", "**重点：**内容", "\\*\\*重点：\\*\\*内容");
  converts("bold before full-width punctuation", "请**停止写入**，再重启", "请{*}停止写入{*}，再重启");
  converts("bold before a colon", "**Note**: x", "*Note*: x");
  converts("bold inside a word", "un**believ**able", "un{*}believ{*}able");
  converts("italic and strikethrough", "这是*重点*和~~旧的~~内容", "这是{_}重点{_}和{-}旧的{-}内容");
  converts("nested formatting", "a ***b*** c", "a *_b_* c");
  converts("bold across lines", "**a\nb**", "*a*\n*b*");
  converts("a bold address", "**https://e.com/a_b** x", "*[https://e.com/a_b]* x");
  converts("formatting that could complete an emoticon", "(~~)~~", "({-}){-}");
  converts("a symbol with nothing to pair with stays in bold", "**C++** 和 **+10%**", "*C++* 和 *+10%*");
  converts("a flag stays in bold", "**--flag** x", "*--flag* x");
  approximates("symbols that would pair stay outside bold", "**+a+**", "\\+{*}a{*}\\+", [1, "+a+", "symbols"]);
  approximates("dashes Jira would turn into a rule or a long dash stay outside bold", "**----** **a -- b**", "\\-\\-\\-\\- *a* \\-\\- *b*", [1, "----", "symbols"], [1, "a -- b", "symbols"]);
  converts("words in brackets stay in bold", "**[重要]** x **[P0] 故障**", "*\\[重要\\]* x *\\[P0\\] 故障*");
  converts("a question stays in bold", "**Why?** x", "*Why?* x");
  approximates("escapes inside bold stay outside it", "**a {b} c**", "*a* \\{{*}b{*}\\} *c*", [1, "a {b} c", "symbols"]);
});

describe("definitions", () => {
  const NOTHING = { warnings: [] };
  it("does not show one that nothing uses, as in GFM", () => assert.deepEqual(markdownToWiki("[注]: 请**停止**写入\n\n[b]"), { wiki: "\\[b\\]", ...NOTHING }));
  it("shows one that has a table right below its paragraph, as on GitHub", () => {
    const table = "| Name |\n| - |";
    for (const text of ["", "Text\n"]) {
      const wiki = `\\[docs\\]: https://e.com/\n${text}\n||Name||`;
      assert.deepEqual(markdownToWiki(`[docs]: https://e.com/\n${text}${table}`), { wiki, ...NOTHING });
    }
    // An empty line in between makes it a definition again.
    assert.deepEqual(markdownToWiki(`[docs]: https://e.com/\n\n${table}`), { wiki: "||Name||", ...NOTHING });
  });
  it("leaves out one that is used, and comments", () => assert.deepEqual(markdownToWiki("[a]\n\n[a]: https://e.com/\n[//]: # (b)\n[c]: <>"), { wiki: "[a|https://e.com/]", ...NOTHING }));
});

it("reads every kind of line end, and a mark at the start", () => {
  assert.deepEqual(unsupportedIn(markdownToWiki("\ufeffa\rb\r\n\r\n![x](/y)")).map(({ line, source }) => [line, source]), [[4, "![x](/y)"]]);
  assert.equal(markdownToWiki("\ufeff见 <https://e.com/中>\rb").wiki, markdownToWiki("见 <https://e.com/中>\nb").wiki);
});

it("reports what only looks like a comment", () => {
  assert.equal(unsupportedIn(markdownToWiki("a\n\n<!--> b -->")).length, 1);
  assert.equal(unsupportedIn(markdownToWiki("a\n\n<!-- b --!> c -->")).length, 1);
});

describe("plain text", () => {
  for (const [markdown, wiki] of [
    ["mydb_max_cache_size", "mydb_max_cache_size"],
    ["5 * 3 - 2 on 2026-12-23", "5 * 3 - 2 on 2026-12-23"],
    ["run --flag", "run \\-\\-flag"],
    ["set {mydb_server} [abc] x|y", "set \\{mydb_server\\} \\[abc\\] x\\|y"],
    ["ok (y) :) :D", "ok \\(y) :\\) :{color}{color}D"],
    ["use \\<cluster-id> & \\&lt;", "use <cluster-id> & &lt;"],
    ["C:\\tmp\\new", "C:\\tmp\\new"],
    ["\\# not a list", "\\# not a list"],
    ["h1. not a heading", "{color}{color}h1. not a heading"],
    ["bq. not a quote", "{color}{color}bq. not a quote"],
    ["wow !a.png! ok!", "wow \\!a.png! ok!"],
  ]) converts(JSON.stringify(markdown), markdown, wiki);
  converts("a double backslash", "\\\\\\\\server\\share x", "\\\\server\\share x");
  converts("a brace before a backslash", "{\\\\*a}", "{color:#172b4d}\\{{color}{color:#172b4d}\\{color}\\*a\\}");
});

describe("code", () => {
  converts("inline", "use `a_b*c*` now", "use {{a_b*c*}} now");
  converts("inline next to Chinese", "用`abc`试", "用{{{}abc{}}}试");
  converts("inline with braces", "use `{{x}}` now", "use {{\\{\\{x\\}\\}}} now");
  converts("block", "```sql\nSELECT '{x}' | *;\n```", "{code:sql}\nSELECT '{x}' | *;\n{code}");
  converts("language alias", "```bash\nls\n```", "{code:shell}\nls\n{code}");
  approximates("unknown language, which Jira would show as Java", "```yaml\na: 1\n```", "{noformat}\na: 1\n{noformat}", [1, "```yaml\na: 1\n```", "language"]);
  approximates("block showing a code macro", "```sql\n{code} x\n```", "{noformat}\n{code} x\n{noformat}", [1, "```sql\n{code} x\n```", "language"]);
  approximates("inline that Jira would unescape", "a `\\*b` c", "a {color:#172b4d}\\{color}{{{}*b{}}} c", [1, "`\\*b`", "codeSymbols"]);
  approximates("a Windows path", "`C:\\tmp\\` a", "{{{}C:\\tmp{}}}\\ a", [1, "`C:\\tmp\\`", "codeSymbols"]);
  approximates("a backslash before a space at its end", "`a \\ ` b\n\n| `\\ ` |\n| - |", "{{a}} \\  b\n\n||\\ ||", [1, "`a \\ `", "codeSymbols"], [3, "`\\ `", "codeSymbols"]);
  converts("a regular expression", "`^\\d+\\.\\d+$`", "{{^\\d+\\.\\d+$}}");
  for (const language of ["", "text", "plain", "none"]) converts(`block without a language, ${JSON.stringify(language)}`, `\`\`\`${language}\na\n\`\`\``, "{noformat}\na\n{noformat}");
  for (const language of ["constructor", "__proto__"]) approximates(`language called ${language}`, `\`\`\`${language}\na\n\`\`\``, "{noformat}\na\n{noformat}", [1, `\`\`\`${language}\na\n\`\`\``, "language"]);
  approximates("block with empty lines around it", "```\n\na\n\n```", "{noformat}\na\n{noformat}", [1, "```\n\na\n\n```", "codeEdges"]);
  approximates("block with all of its lines indented", "```\n  a\n    b\n```", "{noformat}\na\n  b\n{noformat}", [1, "```\n  a\n    b\n```", "codeEdges"]);
  approximates("bold", "**a `b`**", "*a* {{b}}", [1, "`b`", "codeFormat"]);
  reports("indented first line", "```\n  a\nb\n```", "```\n  a\nb\n```", [1, "```\n  a\nb\n```", "this code block"]);
});

describe("a space that does not break, next to signs", () => {
  converts("asterisks", "a *\u00a0*\u00a0* b", "a \\*\u00a0\\*\u00a0\\* b");
  converts("tildes, with a wide space", "~~\u3000~\u3000~~", "\\~\\~\u3000\\~\u3000\\~\\~");
});

describe("links", () => {
  it("knows the addresses of which Atlassian makes a link", () => {
    const isLink = (address: string) => JSON.stringify(readWiki(`[a|${address}]`)).includes('"link"');
    for (const scheme of "http https mailto tel ftp ftps sftp scp ssh git svn cvs mvn file smb xmpp irc irc6 sip sips skype callto facetime whatsapp slack hipchat news nntp feed gopher telnet vnc rdp urn magnet itms notes sourcetree integrity dynamicsnav jamfselfservice".split(" ")) {
      for (const address of [`${scheme}://h/x`, `${scheme.toUpperCase()}://h/x`]) assert.ok(isLinkable(address) && isLink(address), address);
      assert.equal(isLinkable(`${scheme}:x`), isLink(`${scheme}:x`), scheme);
    }
    for (const address of ["javascript:x", "JavaScript:x", "vbscript:x", "data:text/html,x", "blob:x", "about:blank", "sms:1", "geo:1", "x:y"]) assert.ok(!isLinkable(address) && !isLink(address), address);
    // Jira takes these for a page of its own.
    for (const address of ["/a", "#a", "a.md", "", ":", "//h/x"]) assert.ok(!isLinkable(address), address);
  });
  converts("with text", "[文档](https://e.com/a_b-c?a=1&b=2)", "[文档|https://e.com/a_b-c?a=1&b=2]");
  approximates("bare, before Chinese text with formatting, which GFM takes in", "见 https://e.com/a，执行**重启**和`x`。[b](https://e.com/b)", "见 [https{color}{color}://e.com/a，执行\\*\\*重启\\*\\*和`x`。|https://e.com/a，执行**重启**和%60x%60。%5Bb%5D(https://e.com/b)]\\[[b|https://e.com/a，执行**重启**和%60x%60。%5Bb%5D(https://e.com/b)]\\][(https{color}{color}://e.com/b)|https://e.com/a，执行**重启**和%60x%60。%5Bb%5D(https://e.com/b)]", [1, "https://e.com/a，执行**重启**和`x`。[b](https://e.com/b)", "linkSymbols"]);
  converts("to other places than the web", "[a](tel:1) [b](ssh://h/x) ftp://e.com/c", "[a|tel:1] [b|ssh://h/x] [ftp{color}{color}://e.com/c|ftp://e.com/c]");
  it("a line end in a link is a space of the link, if it is a space", () => {
    const result = markdownToWiki("[a\n\\|](https://e.com/)", { newline: "space" });
    assert.deepEqual({ wiki: result.wiki, unsupported: unsupportedIn(result) }, { wiki: markdownToWiki("[a \\|](https://e.com/)").wiki, unsupported: [] });
  });
  converts("bare, in brackets, before bold Chinese text", "见 <https://e.com/a>，执行**重启**和`x`。", "见 [https://e.com/a]，执行{*}重启{*}和{{{}x{}}}。");
  converts("bare, in bold before Chinese text", "**见 <https://e.com/a>**。b", "*见* {*}[https://e.com/a]{*}。b");
  converts("bare, next to round brackets, and in square ones, where GFM has no link", "(https://e.com/a)。见 [https://e.com/b]。", "([https{color}{color}://e.com/a)。见|https://e.com/a)。见] \\[https{color}{color}://e.com/b\\]。");
  approximates("bare, with a bracket in it", "https://e.com/b]c", "[https{color}{color}://e.com/b|https://e.com/b%5Dc]\\][c|https://e.com/b%5Dc]", [1, "https://e.com/b]c", "linkSymbols"]);
  converts("bare, with Chinese in it, up to the next space", "https://e.com/中文/路径?q=测试，见https://e.com/a和b c", "[https{color}{color}://e.com/中文/路径?q=测试，见https{color}{color}://e.com/a和b|https://e.com/中文/路径?q=测试，见https://e.com/a和b] c");
  converts("bare, before a long dash", "https://e.com/a——b", "[https{color}{color}://e.com/a——b|https://e.com/a——b]");
  it("does not make a link where GFM has none and formatting touches the address", () => {
    assert.deepEqual(markdownToWiki("http://a_b/c**b**"), { wiki: "http{color}{color}://a_b/c{*}b{*}", warnings: [] });
  });
  it("says so where Jira makes a link and GFM has none", () => {
    assert.deepEqual(markdownToWiki("http://a_b/c d"), { wiki: "http://a_b/c d", warnings: [{ kind: "approximated", line: 1, source: "http://a_b/c d", reason: APPROXIMATED.address }] });
  });
  converts("bare, next to Chinese", "见<https://e.com/a_b>。", "见[https://e.com/a_b]。");
  converts("bare, running into Chinese", "见https://e.com/a，然后重启", "见[https{color}{color}://e.com/a，然后重启|https://e.com/a，然后重启]");
  converts("by reference", "[a][1]\n\n[1]: https://e.com/", "[a|https://e.com/]");
  converts("with nothing to see in it, which is no link", "a[](https://e.com/)b [ ](https://e.com/ \"t\")[](c.md) d", "ab   d");
  converts("with only a line break in it", "a[<br>](https://e.com/)b", "a\nb");
  approximates("brackets in the text", "[[A-1] b](https://e.com/)", "\\[[A-1|https://e.com/]\\] [b|https://e.com/]", [1, "[A-1] b", "linkSymbols"]);
  reports("only brackets in the text", "[[]](https://e.com/)", "\\[\\[\\]\\](https{color}{color}://e.com/)", [1, "[[]](https://e.com/)", "this text in a link"]);
  approximates("bold code in the text, which stays bold", "**[`a`](https://e.com/)**", "[*a*|https://e.com/]", [1, "`a`", "codeInLink"]);
  approximates("code in the text", "[`a.ts`](https://e.com/)", "[a.ts|https://e.com/]", [1, "`a.ts`", "codeInLink"]);
  converts("a backslash", "[a](https://e.com/b\\c)", "[a|https://e.com/b%5Cc]");
  converts("a line break in the text", "[a<br>b](https://e.com/)", "[a|https://e.com/]\n[b|https://e.com/]");
  approximates("a title", "[a](https://e.com/ \"b\") c", "[a|https://e.com/] c", [1, "[a](https://e.com/ \"b\")", "title"]);
  approximates("a title said elsewhere", "[a]\n\n[a]: https://e.com/ 'b'", "[a|https://e.com/]", [1, "[a]", "title"]);
  approximates("an address that shows as well as its title", "<https://e.com/> [https://e.com/](https://e.com/ \"b\")", "https://e.com/ https://e.com/", [1, "[https://e.com/](https://e.com/ \"b\")", "title"]);
  reports("unsafe address", "[a](javascript:alert%281%29)", "\\[a\\](javascript:alert%281%29)", [1, "[a](javascript:alert%281%29)", "this link"]);
  reports("relative address", "[**a**](b/c.md) [d.md](d.md)", "\\[\\*\\*a\\*\\*\\](b/c.md) \\[d.md\\](d.md)", [1, "[**a**](b/c.md)", "this link"], [1, "[d.md](d.md)", "this link"]);
  reports("an address said elsewhere, with where it is said", "[a][b] c\n\n[b]: d.md", "\\[a\\]\\[b\\] c\n\n\\[b\\]: d.md", [1, "[a][b]", "this link"], [3, "[b]: d.md", "this address"]);
});

describe("a definition that has to be shown", () => {
  const link: [number, string, string] = [3, "[a][b]", "this link"];
  reports("in a list", "- [b]: d.md\n\n[a][b]", "* \\[b\\]: d.md\n\n\n\\[a\\]\\[b\\]", [1, "[b]: d.md", "this address"], link);
  reports("in a quote in a quote, where it takes the quote along", "> > [b]: d.md\n\n[a][b]", "{quote}\n> \\[b\\]: d.md\n{quote}\n\n\\[a\\]\\[b\\]", [1, "> [b]: d.md", "a quote in a quote"], link);
  reports("in what is left as Markdown as well", "2. [b]: d.md\n\n[a][b]", "2. \\[b\\]: d.md\n\n\\[a\\]\\[b\\]", [1, "2. [b]: d.md", "a numbered list that starts at 2"], link);
});

describe("lines after the first one of what is left as Markdown", () => {
  reports("the markers of a quote after a tab", "- > b\n\t> c", "* > b\n\u00a0\u00a0> c", [1, "> b\n  > c", "a quote in a list"]);
  reports("a > in code after a tab", "1.\t```\n\t  a\n\t> b\n\t```", "# ```\n\u00a0\u00a0a\n> b\n```", [1, "```\n  a\n> b\n```", "this code block"]);
  reports("a > in code in a quote", "> ```\n>  a\n>> b\n> ```", "{quote}\n```\n\u00a0a\n> b\n```\n{quote}", [1, "```\n a\n> b\n```", "this code block"]);
  for (const [name, start, wiki] of [["in", "", "one two <b\n>c"], ["in a quote, with", "> ", "{quote}\none two <b\n>c\n{quote}"]]) {
    reports(`a > ${name} a line that starts with 4 spaces`, `${start}one two <b\n    >c`, wiki, [1, "<b\n>", "HTML"]);
  }
  reports("a quote with its marker further to the right than before", ">>- a\n>>\n  >  > b", "{quote}\n>\\- a\n>\n\u00a0\u00a0> b\n{quote}", [1, ">- a\n>\n  > b", "a quote in a quote"]);
  reports("the markers of quotes, with and without spaces", "> a <x\n   >y>", "{quote}\na <x\ny>\n{quote}", [1, "<x\ny>", "HTML"]);
});

describe("images", () => {
  converts("alone", "![图](https://e.com/a.png)", "!https://e.com/a.png|alt=图!");
  approximates("in a paragraph, which goes on after it", "a **![x](https://e.com/i)** b\nc", "a\n\n!https://e.com/i|alt=x!\n\nb\nc", [1, "a **![x](https://e.com/i)** b\nc", "imageLine"]);
  approximates("in a list", "- a\n  ![](https://e.com/i)\n  b\n  c", "* a\n!https://e.com/i!\nb \\\\ c");
  approximates("in a table", "| a ![](https://e.com/i) b<br>c |\n| - |\n| ![](https://e.com/i) |", "||a\n!https://e.com/i!\nb \\\\ c||\n|!https://e.com/i!|", [1, "| a ![](https://e.com/i) b<br>c |", "imageLine"]);
  converts("in a quote", "> a\n> ![](https://e.com/i)", "{quote}\na\n\n!https://e.com/i!\n{quote}");
  converts("by reference", "![a][1]\n\n[1]: https://e.com/i", "!https://e.com/i|alt=a!");
  approximates("with symbols in the address and the description", "![a|b, {c}!](https://e.com/i!j)", "!https://e.com/i%21j|alt=a b c!", [1, "![a|b, {c}!](https://e.com/i!j)", "description"]);
  reports("in a heading", "# a ![b](https://e.com/c.png \"d\")", "h1. a \\!\\[b\\](https{color}{color}://e.com/c.png \"d\")", [1, "![b](https://e.com/c.png \"d\")", "an image in a heading"]);
  reports("in a link", "[![a](https://e.com/b.svg)](https://e.com/)", "[\\!|https://e.com/]\\[[a|https://e.com/]\\][(https{color}{color}://e.com/b.svg)|https://e.com/]", [1, "![a](https://e.com/b.svg)", "an image in a link"]);
  approximates("with a title", "![x](https://e.com/i \"t\")", "!https://e.com/i|alt=x!", [1, "![x](https://e.com/i \"t\")", "title"]);
  converts("next to a link with nothing to see in it", "![](https://e.com/i)[](https://e.com/)", "!https://e.com/i!");
  converts("between line breaks", "a\n![x](https://e.com/i)\nb", "a\n\n!https://e.com/i|alt=x!\n\nb");
  approximates("two on one line", "![](https://e.com/i) ![](https://e.com/j)", "!https://e.com/i!\n\n!https://e.com/j!", [1, "![](https://e.com/i) ![](https://e.com/j)", "imageLine"]);
  reports("at an address that is no web page", "![a](b.png) ![](c.png)", "\\!\\[a\\](b.png) \\!\\[\\](c.png)", [1, "![a](b.png)", "an image"], [1, "![](c.png)", "an image"]);
});

describe("HTML", () => {
  converts("formatting Markdown has too", "<b>a</b> <STRONG>b</STRONG> <i>c</i> <em>d</em> <s>e</s> <del>f</del> <strike>g</strike>", "*a* *b* _c_ _d_ -e- -f- -g-");
  converts("underline", "<u>a</u> 中<ins>文</ins>", "+a+ 中{+}文{+}");
  converts("high and low text, with its symbols", "H<sub>2</sub>O 10<sup>-3</sup> a<sup>[1]</sup> b<sup>(n)</sup>", "H{~}2{~}O 10{^}-3{^} a{^}\\[1\\]{^} b{^}({color}{color}n){^}");
  converts("a macro up high", "a<sup>{color}</sup>", "a{^}{color:#172b4d}\\{{color}color\\}{^}");
  converts("a link up high", "a<sup>[1](https://e.com/)</sup>", "a[{^}1{^}|https://e.com/]");
  converts("in each other", "**a<sup>2</sup>** <b>b *c*</b>", "{*}a{*}{*}{^}2{^}{*} *b* *_c_*");
  converts("code and keys", "<kbd>Ctrl</kbd>+<kbd>C</kbd> <code>a_b &lt;c&gt;</code>", "{{{}Ctrl{}}}\\+{{{}C{}}} {{a_b <c>}}");
  reports("a tag alone", "a <b>b", "a <b>b", [1, "<b>", "HTML"]);
  reports("a tag that says more", "<b class=\"x\">a", "<b class=\"x\">a", [1, "<b class=\"x\">", "HTML"]);
  reports("tags that cross", "<b>a<i>b</b>c</i>", "{*}a<i>b{*}c</i>", [1, "<i>", "HTML"], [1, "</i>", "HTML"]);
  reports("tags around blocks", "<b>\n\na\n\n</b>", "<b>\n\na\n\n</b>", [1, "<b>", "HTML"], [5, "</b>", "HTML"]);
  reports("higher than high", "2<sup>3<sup>4</sup></sup>", "2{^}3<sup>4</sup>{^}", [1, "<sup>4</sup>", "superscript in superscript"]);
  reports("code up high", "a<sup>`b`</sup>", "a{^}`b`{^}", [1, "`b`", "this code in superscript"]);
  reports("bold code up high", "a<sup>**`b`**</sup>", "a{*}{^}`b`{^}{*}", [1, "`b`", "this code in superscript"]);
});

describe("blocks", () => {
  converts("heading and paragraphs", "## 标题\n\na\n\nb", "h2. 标题\n\na\n\nb");
  converts("line breaks", "a\nb  \nc<br>d", "a\nb\nc\nd");
  converts("empty lines", "a<br><br>b\n\\\n\\\nc", "a\n\\\\\nb\n\\\\\n\\\\\nc");
  converts("an empty line at the start", "<br>a\n\n<br><br>b<br>", "\u200b\na\n\n\u200b\n\\\\\nb");
  converts("an empty line at the start of an item", "- <br>a\n- b\n\n  <br>c", "* \u200b\na\n* b\n\\\\\n\u200b\nc");
  converts("line breaks next to an image, which end its line", "![](https://e.com/i)<br><br>a", "!https://e.com/i!\n\na");
  converts("line breaks in a heading", "# a<br>b\n\nc\nd\n===", "h1. a \\\\ b\n\nh1. c \\\\ d");
  converts("spaces that show", "\u3000\u3000a&nbsp;&nbsp;b\n\n&nbsp;\n\nc", "\u3000\u3000a\u00a0\u00a0b\n\n\u00a0\n\nc");
  converts("comments, which show nothing", "a <!-- x --> b\n\n<!-- y\n\nz -->\n\nc", "a  b\n\nc");
  it("does not show a comment in what it reports either", () => {
    assert.equal(markdownToWiki("<!-- x --><p>y</p>").wiki, "<p>y</p>");
  });
  it("does not show a comment either in what is left after something in it was left", () => {
    // Wiki markup cannot go on after a nested list. ADF only has no table there.
    assert.ok(!markdownToWiki("> - a\n>   - b\n>\n>   | <!-- x --> c |\n>   | - |").wiki.includes("x"));
  });
  converts("paragraphs in a list", "- a\n\n  b\n- c", "* a\n\\\\\nb\n* c");
  converts("paragraphs in a list, after code", "- a\n  ```\n  x\n  ```\n  b\n  c\n\n  d\n- e", "* a\n{noformat}\nx\n{noformat}\nb \\\\ c \\\\  \\\\ d\n* e");
  it("can join lines, as GFM documents do", () => {
    assert.equal(markdownToWiki("a\nb", { newline: "space" }).wiki, "a b");
  });
  converts("nested list", "1. a\n2. b\n   - c\n3. d", "# a\n# b\n#* c\n# d");
  converts("list with code", "1. run\n   ```sql\n   SELECT 1;\n   ```\n2. done", "# run\n{code:sql}\nSELECT 1;\n{code}\n# done");
  it("gives the line of the item, not of its text", () => assert.deepEqual(unsupportedIn(markdownToWiki("a\n\n- [x]\n  [b](c)")).map(({ line }) => line), [4]));
  it("joins a numbered list that goes on after code, and says so", () => {
    const markdown = "1. a\n\n```\nx\n```\n\n2. b";
    assert.deepEqual(markdownToWiki(markdown), { wiki: "# a\n{noformat}\nx\n{noformat}\n# b", warnings: [{ kind: "approximated", line: 1, source: markdown, reason: APPROXIMATED.joinedList }] });
  });
  converts("quote", "> a **b**\n>\n> - c", "{quote}\na *b*\n\n* c\n{quote}");
  converts("rule", "a\n\n---\n\nb", "a\n\n----\n\n\nb");
  reports("a list that starts late", "2. a\n3. [x] b\n   - c\n4. d\n5.", "2. a\n3. \\[x\\] b\n   \\- c\n4. d\n5.", [1, "2. a\n3. [x] b\n   - c\n4. d\n5.", "a numbered list that starts at 2"]);
  reports("a list that starts late, but not what is after it", "2. a\n\n```sh\nb\n```\n\n3. c\n\n**d**", "2. a\n\n{code:shell}\nb\n{code}\n\n3. c\n\n*d*", [1, "2. a", "a numbered list that starts at 2"], [7, "3. c", "a numbered list that starts at 3"]);
  reports("a list that starts at 0, and not the one that goes on", "0. a\n\nb\n\n1. c", "0. a\n\nb\n\n# c", [1, "0. a", "a numbered list that starts at 0"]);
  reports("a loose list that starts late", "2. a\n\n   ```\n   b\n   ```\n\n3. c\n\n4. d", "2. a\n\\\\\n   ```\n   b\n   ```\n\\\\\n3. c\n\\\\\n4. d", [1, "2. a\n\n   ```\n   b\n   ```\n\n3. c\n\n4. d", "a numbered list that starts at 2"]);
  reports("a late start inside another list", "- a\n\n  3. b", "* a\n\\\\\n3. b", [3, "3. b", "a numbered list that starts at 3"]);
  reports("text after a nested list", "1. a\n   - b\n     - c\n\n   d\n2. e", "1. a\n   \\- b\n     \\- c\n\\\\\n   d\n2. e", [1, "1. a\n   - b\n     - c\n\n   d\n2. e", "this list item"]);
  reports("two lists in an item", "- a\n  - b\n  * c\n- d", "\\- a\n  \\- b\n  \\* c\n\\- d", [1, "- a\n  - b\n  * c\n- d", "this list item"]);
  reports("heading in a quote", "> # a `b`\n>\n> c", "{quote}\n\\# a `b`\n\nc\n{quote}", [1, "# a `b`", "this heading in a quote"]);
  reports("nested quotes", "> a\n>\n> > b\n> > > c\n>\n> d", "{quote}\na\n\n> b\n> > c\n\nd\n{quote}", [3, "> b\n> > c", "a quote in a quote"]);
  reports("table in a list", "- a\n\n  | b |\n  | - |\n  | c |", "* a\n\\\\\n\\| b \\|\n\\| - \\|\n\\| c \\|", [3, "| b |\n| - |\n| c |", "a table in a list"]);
  reports("steps after a table", "1. a\n\n   | b |\n   | - |\n\n   c\n2. d\n3. e", "# a\n\\\\\n\\| b \\|\n\\| - \\|\n\\\\\nc\n# d\n# e", [3, "| b |\n| - |", "a table in a list"]);
  reports("rule in a list in a quote", "> - a\n>\n>   ---\n> - b\n>\n> c", "{quote}\n* a\n\\\\\n\\-\\-\\-\n* b\n\n\nc\n{quote}", [3, "---", "a rule in a list"]);
  reports("a collapsed section", "<details open>\n<summary><b>a</b>\nb</summary>\n\n- c\n\n</details>", "<details open>\n<summary><b>a</b>\nb</summary>\n\n* c\n\n\n</details>", [1, "<details open>\n<summary><b>a</b>\nb</summary>", "HTML"], [7, "</details>", "HTML"]);
  reports("text in a collapsed section", "<details><summary>a</summary>\nb\nc</details>", "<details><summary>a</summary>\nb\nc</details>", [1, "<details><summary>a</summary>\nb\nc</details>", "HTML"]);
  reports("other HTML in a collapsed section", "<details><i>a</i></details>", "<details><i>a</i></details>", [1, "<details><i>a</i></details>", "HTML"]);
  reports("footnote", "a[^1]\n\n[^1]: b\n\n    c", "a\\[\\^1\\]\n\n\\[\\^1\\]: b\n\\\\\n    c", [1, "[^1]", "a footnote"], [3, "[^1]: b\n\n    c", "a footnote"]);
});

describe("tables", () => {
  const table = (cell: string) => `| A | B |\n| - | - |\n| ${cell} | c |`;
  converts("cells", table("**x**`y`"), "||A||B||\n|{*}x{*}{{{}y{}}}|c|");
  converts("empty cell and line break", `${table("a<br>b")}\n| | d |`, "||A||B||\n|a\nb|c|\n| |d|");
  approximates("a pipe in code", table("`a \\| b`"), "||A||B||\n|{{a}} {color:#172b4d}|{color} {{b}}|c|", [3, "`a \\| b`", "codeSymbols"]);
  approximates("columns that are not on the left", "| a | b | c |\n| :-: | -: | :- |\n| d | e | f |", "||a||b||c||\n|d|e|f|", [1, "| a | b | c |\n| :-: | -: | :- |\n| d | e | f |", "alignment"]);
  it("leaves out the cells that the header does not have, as in GFM", () => {
    assert.deepEqual(markdownToWiki("| a |\n| - |\n| b | <host> [c](d) |\n| e"), { wiki: "||a||\n|b|\n|e|", warnings: [] });
  });
  converts("a bracket that ends in the next cell", table("[0 | 1]").replace(" | c |", " |"), "||A||B||\n|{color:#172b4d}\\[{color}0|1\\]|");
  converts("a bracket in code that ends in the next cell", "| `[0` | 1] |\n| - | - |", "||{color:#172b4d}{{\\[0}}{color}||1\\]||");
  converts("an image mark that ends in the next cell", "| !0 | 1! |\n| - | - |", "||{color:#172b4d}\\!{color}0||1!||");
  converts("a macro that ends in the next cell", "| {color:red} | {color} |\n| - | - |", "||{color:#172b4d}\\{{color}color:red\\}||\\{color\\}||");
  converts("a pipe in text", table("x a\\|b"), "||A||B||\n|x a{color:#172b4d}|{color}b|c|");
});

it("leaves a list with a task in it as it is", () => {
  const reason = "This library does not convert task lists";
  const list = "- [x] a **b**\n- c\n  - [ ] [d](https://e.com/)";
  assert.deepEqual(markdownToWiki(`**a**\n\n${list}`), {
    wiki: "*a*\n\n\\- \\[x\\] a \\*\\*b\\*\\*\n\\- c\n\u00a0\u00a0\\- \\[ \\] \\[d\\](https{color}{color}://e.com/)", warnings: [{ kind: "unsupported", line: 3, source: list, reason }],
  });
  assert.deepEqual(markdownToWiki("- a\n  - [ ] b\n- **c**"), { wiki: "* a\n\\\\\n\\- \\[ \\] b\n* *c*", warnings: [{ kind: "unsupported", line: 2, source: "- [ ] b", reason }] });
  assert.deepEqual(markdownToAdf("- [X] a").adf.content, [{ type: "paragraph", content: [{ type: "text", text: "- [X] a" }] }]);
});

it("reports everything in one list, in the order of the text", () => {
  assert.deepEqual(markdownToWiki("**`a`**\n\n![b](b.png)\n\n**`c`**").warnings.map(({ kind, line }) => [kind, line]), [["approximated", 1], ["unsupported", 3], ["approximated", 5]]);
});

it("leaves the blocks around what it reports alone", () => {
  assert.deepEqual(markdownToWiki("**a**\n\n![x](x.png) b\n\n- c"), {
    wiki: "*a*\n\n\\!\\[x\\](x.png) b\n\n* c",
    warnings: [{ kind: "unsupported", line: 3, source: "![x](x.png)", reason: "Jira cannot show an image" }],
  });
});

it("handles empty and blank input", () => {
  for (const markdown of ["", " \n\n "]) assert.deepEqual(markdownToWiki(markdown), { wiki: "", warnings: [] });
});

it("keeps long input fast", () => {
  const started = performance.now();
  markdownToWiki("> - ".repeat(100));
  for (const part of ["1. a\n\n   ---\n", "- > # a\n", "2. - a\n\n   b\n"]) markdownToWiki(part.repeat(8_000 / part.length));
  for (const part of ["\\", "[", "| a ", "中`", "http://e.c ", "这是**重点**和`code`。\n"]) markdownToWiki(part.repeat(32_000 / part.length));
  for (const part of ["| a |\n| -: |\n| b |\n\n", "- [x] a\n"]) markdownToWiki(part.repeat(300));
  markdownToWiki("a <!-- b ".repeat(4_000));
  assert.ok(performance.now() - started < 10_000 * SLOWER);
});

describe("time does not grow with the square of the length", () => {
  const line = (cell: string, columns: number) => `|${`${cell}|`.repeat(columns)}\n`;
  // Each of them took more than ten seconds when it did, and takes about one or less now.
  const LONG: Record<string, string> = {
    "spaces": `a${" ".repeat(200_000)}b`,
    "non-breaking spaces": `a${"\u00a0".repeat(200_000)}b`,
    "empty lines in a wrong block": `- [x] a${"\n".repeat(100_000)}  b`,
    "definitions in quotes in quotes": Array.from({ length: 700 }, (_, i) => `> > [b${i}]: d${i}.md\n\n[a][b${i}]\n\n`).join(""),
    "spaces in code": `\`a${" ".repeat(200_000)}b\``,
    "backslashes": "\\".repeat(250_000),
    "braces": "{".repeat(200_000),
    "addresses in one word": `x${"http://a,".repeat(12_000)}`,
    "one address": `<https://e.com/${"a".repeat(100_000)}>`,
    "tags that end nothing": `${"<b>".repeat(30_000)}a${"</i>".repeat(30_000)}`,
    "signs in an address": "www.|".repeat(5_000),
    "signs in a link": `[a${" **|** |".repeat(2_500)}](https://e.com/)`,
    "lists of two kinds in each other": "1. - ".repeat(500),
    "wrong cells next to each other": line("a", 1_000) + line("-", 1_000) + line("<x y>", 1_000),
  };
  for (const [name, markdown] of Object.entries(LONG)) {
    it(name, () => {
      const started = performance.now();
      markdownToWiki(markdown);
      assert.ok(performance.now() - started < 5_000 * SLOWER);
    });
  }

  it("lists in each other are read by Jira up to 20 levels", () => {
    assert.deepEqual(unsupportedIn(markdownToWiki(`${"- ".repeat(20)}a`)), []);
    const { wiki, warnings } = markdownToWiki(`${"- ".repeat(21)}a`);
    assert.deepEqual(warnings, [{ kind: "unsupported", line: 1, source: "- a", reason: "Jira cannot show this list in a list" }]);
    assert.ok(wiki.endsWith("\\- a"), wiki);
    assert.deepEqual(unsupportedIn(markdownToAdf(`${"- ".repeat(21)}a`)), []);
  });

  it("a link is cut in at most 51 parts, as each of them repeats the address", () => {
    const link = (signs: number) => `[a${"|a".repeat(signs)}](https://e.com/)`;
    assert.deepEqual(unsupportedIn(markdownToWiki(link(50))), []);
    assert.deepEqual(unsupportedIn(markdownToWiki(link(51))), [{ kind: "unsupported", line: 1, source: link(51), reason: "Jira cannot show this text in a link" }]);
    assert.deepEqual(unsupportedIn(markdownToAdf(link(51))), []);
  });

  it("lists that no other goes on counting", () => {
    const children = Array.from({ length: 150_000 }, (): List => ({ type: "list", ordered: false, children: [] }));
    const started = performance.now();
    assert.equal(resolve({ type: "root", children }, { join: true }).children.length, children.length);
    assert.ok(performance.now() - started < 5_000 * SLOWER);
  });

  it("a table that asks for millions of cells is left as Markdown, where GitHub gives up too", () => {
    const table = (rows: number) => line("a", 1_000) + line("-", 1_000) + "| b |\n".repeat(rows);
    assert.deepEqual(unsupportedIn(markdownToWiki(table(5))), []);
    assert.deepEqual(unsupportedIn(markdownToWiki(table(600))).map(({ reason }) => reason), ["Jira cannot show a table"]);
  });
});

describe("odd input", () => {
  it("reads any number of marks at the start", () => {
    for (const mark of ["\ufeff", "\ufeff\ufeff\ufeff"]) assert.deepEqual(markdownToWiki(`${mark}a ![x](y)`), markdownToWiki("a ![x](y)"));
  });
  it("shows the character U+0000 as CommonMark does, also in what it leaves as Markdown", () => {
    assert.deepEqual(markdownToWiki("a\0"), { wiki: "a\ufffd", warnings: [] });
    assert.equal(markdownToWiki("<x y=\"\0\">").wiki, "<x y=\"\ufffd\">");
  });
  it("shows half an emoji, as at the end of a text that was cut off, as GitHub does", () => {
    const half = "😀"[0];
    assert.deepEqual(markdownToWiki(`a ${half}`), { wiki: "a \ufffd", warnings: [] });
    assert.deepEqual(markdownToAdf(`[a](${half})`).warnings.map(({ source }) => source), ["[a](\ufffd)"]);
  });
  it("says what is wrong with a value of another type", () => {
    for (const value of [undefined, null, 5, {}, ["a"]]) {
      assert.throws(() => markdownToWiki(value as string), { name: "TypeError", message: /^The Markdown has to be a string, not (undefined|null|number|object)$/ });
      assert.throws(() => wikiToMarkdown(value as string), { name: "TypeError", message: /^The wiki markup has to be a string/ });
    }
    assert.throws(() => markdownToWiki("a", { newline: "lines" as "break" }), { name: "TypeError", message: /"break" or "space", not "lines"/ });
    assert.throws(() => markdownToWiki("a", { newline: 1n as unknown as "break" }), { name: "TypeError", message: /"break" or "space", not "1"/ });
  });
});

it("never loses text", () => {
  const markdown = "# 诊断\n\n1. 执行 `a\\*b`\n   > 引用 **x{y}**\n\n   | a | b |\n   | - | - |\n   | [0 | 1) |\n2. \\\\\\\\s\\t [a|b](https://e.com)";
  const shown = [...textOf(seenInJira(markdownToWiki(markdown).wiki))];
  let at = -1;
  for (const c of textOf(seenInMarkdown(markdown))) assert.notEqual((at = shown.indexOf(c, at + 1)), -1, c);
});

describe("names of macros in code, which Jira also finds in the braces of code", () => {
  converts("in a list", "* `code`\n* `code`", "* {{{}code{}}}\n* {{{}code{}}}");
  converts("in a table", "| `color` | `color` |\n| - | - |", "||{{{}color{}}}||{{{}color{}}}||");
  converts("before a code block", "* `code:js`\n\n```js\na\n```\n\nb", "* {{{}code:js{}}}\n\n\n{code:javascript}\na\n{code}\n\nb");
});

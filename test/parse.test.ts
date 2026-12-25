// What Markdown is read as: what GitHub reads, and nothing of our own on top.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Link, List, Nodes, Paragraph, Root, Table } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { parseMarkdown, plainLines } from "../src/gfm/parse.ts";
import { everything } from "../src/gfm/tree.ts";
import { SLOWER } from "./time.ts";

/** micromark as it is, without the fixes in `parse.ts`. */
const plain = (markdown: string) => fromMarkdown(markdown, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });

const NAMES: Partial<Record<Nodes["type"], string>> = {
  paragraph: "p", blockquote: "quote", tableRow: "row", tableCell: "cell", emphasis: "em", delete: "del", inlineCode: "code", thematicBreak: "hr", break: "br", footnoteDefinition: "note",
};

/** A tree in one line: `ol2(li(p("b")))` is a list that starts at 2, with one item that holds a paragraph. */
function written(node: Nodes): string {
  if (node.type === "text") return JSON.stringify(node.value);
  const inside = "children" in node ? node.children.map(written).join(" ") : "value" in node ? JSON.stringify(node.value) : "";
  switch (node.type) {
    case "root": return inside;
    case "heading": return `h${node.depth}(${inside})`;
    case "list": return `${node.ordered ? `ol${node.start}` : "ul"}(${inside})`;
    case "listItem": return `li${node.checked === true ? "[x]" : node.checked === false ? "[ ]" : ""}(${inside})`;
    case "link": return `link[${node.url}](${inside})`;
    case "linkReference": return `ref[${node.identifier}](${inside})`;
    case "image": return `image[${node.url}](${JSON.stringify(node.alt)})`;
    case "definition": return `def[${node.identifier}](${[node.url, ...(node.title ? [node.title] : [])].map(part => JSON.stringify(part)).join(" ")})`;
    default: return `${NAMES[node.type] ?? node.type}(${inside})`;
  }
}

/** Reports to the user use the places: each is where it says, in its parent, and the blocks leave out nothing but space. */
function checkPlaces(root: Root, source: string) {
  const check = (node: Nodes, from: number, to: number) => {
    const { start, end } = node.position!;
    assert.ok(from <= start.offset! && start.offset! <= end.offset! && end.offset! <= to, `${node.type} is not in its parent`);
    for (const { line, column, offset } of [start, end]) {
      const before = source.slice(0, offset).split("\n");
      assert.deepEqual([line, column], [before.length, before.at(-1)!.length + 1]);
    }
    if (!("children" in node)) return;
    let last = start.offset!;
    for (const child of node.children) {
      check(child, last, end.offset!);
      last = child.position!.end.offset!;
    }
  };
  check(root, 0, source.length);
  const left = root.children.reduceRight((text, { position }) => text.slice(0, position!.start.offset) + text.slice(position!.end.offset), source);
  assert.equal(left.trim(), "");
}

type Row = [markdown: string, expected: string];

/** The same as micromark without our fixes. */
const same = (rows: Row[]) => rows.forEach(([markdown, expected]) => it(JSON.stringify(markdown), () => {
  const root = parseMarkdown(markdown);
  assert.equal(written(root), expected);
  assert.deepEqual(root, plain(plainLines(markdown)));
  checkPlaces(root, plainLines(markdown));
}));

/** What micromark alone reads in another way. If this fails there, a fix is no longer needed. */
const fixed = (rows: Row[]) => rows.forEach(([markdown, expected]) => it(JSON.stringify(markdown), () => {
  const root = parseMarkdown(markdown);
  assert.equal(written(root), expected);
  assert.notEqual(written(plain(markdown)), expected);
  checkPlaces(root, markdown);
}));

/** What micromark alone reads the same, but does not say where it is. */
const placed = (rows: Row[]) => rows.forEach(([markdown, expected]) => it(JSON.stringify(markdown), () => {
  const root = parseMarkdown(markdown);
  assert.equal(written(root), expected);
  assert.throws(() => checkPlaces(plain(markdown), markdown));
  checkPlaces(root, markdown);
}));

describe("a list that is empty or does not start at 1", () => {
  describe("can follow indented code", () => fixed([
    ["    code\n2. b", `code("code") ol2(li(p("b")))`],
    ["x\n\n    code\n\n2. b\n3. c", `p("x") code("code") ol2(li(p("b")) li(p("c")))`],
    ["- a\n\n      code\n\n  2. b", `ul(li(p("a") code("code") ol2(li(p("b")))))`],
    ["> a\n> \n>      2. b\n> 3. c", `quote(p("a") code(" 2. b") ol3(li(p("c"))))`],
    ["    code\n-", `code("code") ul(li())`],
    ["    code\n-\n  b", `code("code") ul(li(p("b")))`],
    ["    code\n> 2. b", `code("code") quote(ol2(li(p("b"))))`],
  ]));
  describe("can be the first thing in a quote, an item or a footnote", () => fixed([
    ["a\n> 2. b", `p("a") quote(ol2(li(p("b"))))`],
    ["a\n> -", `p("a") quote(ul(li()))`],
    ["a\n- 2. b", `p("a") ul(li(ol2(li(p("b")))))`],
    ["- a\n  > 2. b", `ul(li(p("a") quote(ol2(li(p("b"))))))`],
    ["a\n[^1]: 2. b", `p("a") note(ol2(li(p("b"))))`],
  ]));
  describe("cannot interrupt a paragraph", () => same([
    ["a\n2. b", `p("a\\n2. b")`],
    ["a\n*", `p("a\\n*")`],
    ["- a\n  2. b", `ul(li(p("a\\n2. b")))`],
    ["a\n> b\n> 2. c", `p("a") quote(p("b\\n2. c"))`],
    ["| a |\n2. b", `p("| a |\\n2. b")`],
    ["[a]: b\n2. c", `def[a]("b") p("2. c")`],
  ]));
  describe("needs no fix elsewhere", () => same([
    ["a\n1. b", `p("a") ol1(li(p("b")))`],
    ["    code\n1. b", `code("code") ol1(li(p("b")))`],
    ["```\ncode\n```\n2. b", `code("code") ol2(li(p("b")))`],
    ["# a\n2. b", `h1("a") ol2(li(p("b")))`],
    ["> a\n2. b", `quote(p("a")) ol2(li(p("b")))`],
  ]));
});

describe("what else can follow indented code", () => same([
  ["    code\nb", `code("code") p("b")`],
  ["    code\n\n    code", `code("code\\n\\ncode")`],
  ["    code\n<br>", `code("code") html("<br>")`],
  ["    code\n[a]: b", `code("code") def[a]("b")`],
  ["    code\n| a |\n| - |", `code("code") table(row(cell("a")))`],
]));

describe("a line that is not indented or quoted like the paragraph above it", () => {
  describe("ends the list or quote if it is a tag alone, and takes in the lines after it", () => fixed([
    ["- a\n<br>\nz", `ul(li(p("a"))) html("<br>\\nz")`],
    ["- a\n<br>\n\nz", `ul(li(p("a"))) html("<br>") p("z")`],
    ["> a\n<br>\nz\n\nb", `quote(p("a")) html("<br>\\nz") p("b")`],
    ["> - a\n</b>\n> b", `quote(ul(li(p("a")))) html("</b>\\n> b")`],
  ]));
  same([
    ["- a\n<br>", `ul(li(p("a"))) html("<br>")`],
    ["- a\n<div>\nz", `ul(li(p("a"))) html("<div>\\nz")`],
    ["- a\n<br> z", `ul(li(p("a\\n" html("<br>") " z")))`],
    ["- a\n  <br>\n  z", `ul(li(p("a\\n" html("<br>") "\\nz")))`],
    ["a\n<br>\nz", `p("a\\n" html("<br>") "\\nz")`],
    ["- a\nz", `ul(li(p("a\\nz")))`],
    ["> a\n    > z", `quote(p("a\\n> z"))`],
    // The first row of a table is only a line of the paragraph until the second row comes, which has to be in its place.
    ["- a\n| b | c |\n\t| - | - |\n\t| d | e |", `ul(li(p("a") table(row(cell("b") cell("c")) row(cell("d") cell("e")))))`],
    ["1. a\n   - b\n| c |\n     | - |", `ol1(li(p("a") ul(li(p("b") table(row(cell("c")))))))`],
    ["- a\n| b | c |\n| - | - |", `ul(li(p("a\\n| b | c |\\n| - | - |")))`],
  ]);
});

describe("bold, italics and strikethrough", () => {
  describe("a symbol next to them is like a letter, unless it is one of ASCII", () => {
    fixed([
      ["**完成✅**下一步", `p(strong("完成✅") "下一步")`],
      ["**a→**b", `p(strong("a→") "b")`],
      ["~~价格￥~~元", `p(del("价格￥") "元")`],
      ["见**→b**", `p("见" strong("→b"))`],
      ["中**⚠️注意**", `p("中" strong("⚠️注意"))`],
      ["**a\n✅**b", `p(strong("a\\n✅") "b")`],
      ["[**a✅**b](https://e.com/)", `p(link[https://e.com/](strong("a✅") "b"))`],
      ["_a_→", `p("_a_→")`],
    ]);
    same([
      ["**a+**b", `p("**a+**b")`],
      ["**好✔️**后", `p(strong("好✔️") "后")`],
      ["**完成🚩**下一步", `p(strong("完成🚩") "下一步")`],
      ["**✅** ✅**a**", `p(strong("✅") " ✅" strong("a"))`],
      ["a_→_b", `p("a_→_b")`],
    ]);
  });
  // An old number of the Aegean islands, which takes two units of a string.
  describe("punctuation is that also beyond the first 65536 characters", () => fixed([["**a\u{10100}**b", `p("**a\u{10100}**b")`]]));
  describe("`*` and `_` look past a `~`", () => {
    fixed([
      ["*~*a", `p("*~*a")`],
      ["*a**~", `p(em("a") "*~")`],
    ]);
    same([["中**~~a~~**文", `p("中" strong(del("a")) "文")`]]);
  });
  describe("pairs of all signs are found together, from left to right", () => {
    fixed([
      ["*a* ~~b *c~~ d*", `p(em("a") " " del("b *c") " d*")`],
      ["~a~~ b~", `p("~a~~ b~")`],
      // How long a run is counts as it was written: together with the first one the last one has 3 signs.
      ["a*b *c**", `p("a*b " em("c") "*")`],
    ]);
    same([
      ["~~a *b~~ c*", `p(del("a *b") " c*")`],
      ["***a** b*", `p(em(strong("a") " b"))`],
      ["b ~~~a~~~", `p("b ~~~a~~~")`],
    ]);
  });
});

describe("Chinese text, without rules of our own", () => same([
  ["**重点**内容", `p(strong("重点") "内容")`],
  ["**重点：**内容", `p("**重点：**内容")`],
  ["**重点：** 内容", `p(strong("重点：") " 内容")`],
  ["这是~~“旧”~~内容", `p("这是~~“旧”~~内容")`],
  ["https://e.com/a，然后重启", `p(link[https://e.com/a，然后重启]("https://e.com/a，然后重启"))`],
  ["见 https://e.com/a 。", `p("见 " link[https://e.com/a]("https://e.com/a") " 。")`],
  ["见 https://e.com/文档?q=中.", `p("见 " link[https://e.com/文档?q=中]("https://e.com/文档?q=中") ".")`],
]));

describe("the spaces around an address are no part of it", () => fixed([
  ["[a](<https://e.com/ >)", `p(link[https://e.com/]("a"))`],
]));

describe("bare addresses", () => {
  describe("of the web go to the next space or `<`, without the signs at the end", () => {
    fixed([
      ["https://e.com/a_(Inc.)", `p(link[https://e.com/a_(Inc.)]("https://e.com/a_(Inc.)"))`],
      ["https://e.com/a[1],", `p(link[https://e.com/a[1]]("https://e.com/a[1]") ",")`],
      ["https://e.com/((a);)!", `p(link[https://e.com/((a);)]("https://e.com/((a);)") "!")`],
      ["https://e.com/a\u00a0b c", `p(link[https://e.com/a\u00a0b]("https://e.com/a\u00a0b") " c")`],
      ["https://e.com/a[^1]\n\n[^1]: b", `p(link[https://e.com/a[^1]]("https://e.com/a[^1]")) note(p("b"))`],
    ]);
    same([
      ["(https://e.com/a_(b)).", `p("(" link[https://e.com/a_(b)]("https://e.com/a_(b)") ").")`],
      ["*www.e.com/a*.", `p(em(link[http://www.e.com/a]("www.e.com/a")) ".")`],
      ["https://e.com/?a&amp;b&lt;&gt;;<b>", `p(link[https://e.com/?a&amp;b]("https://e.com/?a&amp;b") "<>;" html("<b>"))`],
      ["https://localhost:4000", `p(link[https://localhost:4000]("https://localhost:4000"))`],
    ]);
  });
  describe("have no `_` in the last two parts of their domain, if it has up to 10 periods", () => {
    fixed([
      ["https://a_b.c.d_. e", `p("https://a_b.c.d_. e")`],
      ["https://a.b_\nc", `p("https://a.b_\\nc")`],
      [`https://${"a.".repeat(11)}b_c`, `p(link[https://${"a.".repeat(11)}b_c]("https://${"a.".repeat(11)}b_c"))`],
    ]);
    same([
      ["https://a_b.c.d", `p(link[https://a_b.c.d]("https://a_b.c.d"))`],
      ["https://a.b_c", `p("https://a.b_c")`],
      ["https://a.b_", `p(link[https://a.b]("https://a.b") "_")`],
      ["https://a.b_\t", `p(link[https://a.b]("https://a.b") "_")`],
    ]);
  });
  describe("start with `www.` after a space or one of `*_~(`, or with a scheme that is not in a word", () => {
    fixed([
      ["ftp://e.com/a", `p(link[ftp://e.com/a]("ftp://e.com/a"))`],
      ["www.", `p("www.")`],
      ["WWW.e.com", `p("WWW.e.com")`],
      ["\u00a0www.e.com", `p("\u00a0www.e.com")`],
      ["https://。a https://→a", `p("https://。a " link[https://→a]("https://→a"))`],
      ["https://\u{10100}a", `p("https://\u{10100}a")`],
    ]);
    same([
      ["www. a", `p(link[http://www]("www") ". a")`],
      ["中www.e.com (www.e.com", `p("中www.e.com (" link[http://www.e.com]("www.e.com"))`],
      ["ahttps://e.com 中HTTPS://e.com", `p("ahttps://e.com 中" link[HTTPS://e.com]("HTTPS://e.com"))`],
    ]);
  });
  describe("of the web are none after a `[` that is still open", () => {
    fixed([
      ["[https://e.com/a]", `p("[https://e.com/a]")`],
      ["[见 www.e.com]", `p("[见 www.e.com]")`],
      ["https://e.com ![a\nhttps://e.com", `p(link[https://e.com]("https://e.com") " ![a\\nhttps://e.com")`],
      ["[a\n\nhttps://e.com/a]", `p("[a") p(link[https://e.com/a]]("https://e.com/a]"))`],
    ]);
    same([
      ["[a] https://e.com/a", `p("[a] " link[https://e.com/a]("https://e.com/a"))`],
      ["[a](b) https://e.com/a", `p(link[b]("a") " " link[https://e.com/a]("https://e.com/a"))`],
      ["[https://e.com/a](b)", `p(link[b]("https://e.com/a"))`],
    ]);
  });
  describe("of mail are found in all text that is not in a link", () => {
    fixed([
      ["mailto:a@b.cd xmpp:a@b.cd/e", `p(link[mailto:a@b.cd]("mailto:a@b.cd") " " link[xmpp:a@b.cd/e]("xmpp:a@b.cd/e"))`],
      ["mailto:a@b.c@d", `p("mailto:a@" link[b.c@d]("b.c@d"))`],
      ["www.a@b.cd", `p(link[http://www.a@b.cd]("www.a@b.cd"))`],
    ]);
    placed([
      ["[a@b.cd], x/a@b.cd", `p("[" link[mailto:a@b.cd]("a@b.cd") "], x/" link[mailto:a@b.cd]("a@b.cd"))`],
      ["a\\@b.cd a&#64;b\\.cd", `p(link[mailto:a@b.cd]("a@b.cd") " " link[mailto:a@b.cd]("a@b.cd"))`],
      ["> &amp; [  \n>   a@b.cd\n> \\_a@b.cd  \n> c", `quote(p("& [" br() link[mailto:a@b.cd]("a@b.cd") "\\n" link[mailto:_a@b.cd]("_a@b.cd") br() "c"))`],
    ]);
    same([
      ["_a@b.cd a_b+c.d@e-f.g_h", `p(link[mailto:_a@b.cd]("_a@b.cd") " " link[mailto:a_b+c.d@e-f.g_h]("a_b+c.d@e-f.g_h"))`],
      ["a@b.c1 a@b a@b.cd- a@b.cd.", `p("a@b.c1 a@b a@b.cd- " link[mailto:a@b.cd]("a@b.cd") ".")`],
      ["a@b@c.de", `p("a@" link[mailto:b@c.de]("b@c.de"))`],
      ["[a@b.cd](e) `a@b.cd` <b>a@b.cd", `p(link[e]("a@b.cd") " " code("a@b.cd") " " html("<b>") link[mailto:a@b.cd]("a@b.cd"))`],
      ["[a@b.cd][e]\n\n[e]: /f", `p(ref[e]("a@b.cd")) def[e]("/f")`],
    ]);
  });
  it("have the right line in a task with its text in the next line", () => {
    const [list] = parseMarkdown("- [ ] \n  a@b.cd").children as List[];
    const [link] = (list.children[0].children[0] as Paragraph).children;
    assert.deepEqual(link.position, { start: { line: 2, column: 3, offset: 9 }, end: { line: 2, column: 9, offset: 15 } });
  });
  describe("in a table have a `|` for `\\|`", () => {
    fixed([["| <https://e.com/a\\|b> |\n| - |", `table(row(cell(link[https://e.com/a|b]("https://e.com/a|b"))))`]]);
    fixed([["| a |\n| - |\n| https://e.com/a\\|b |", `table(row(cell("a")) row(cell(link[https://e.com/a|b]("https://e.com/a|b"))))`]]);
    same([["https://e.com/a\\|b", `p(link[https://e.com/a\\|b]("https://e.com/a\\\\|b"))`]]);
  });
  it("are found fast in long texts", () => {
    for (const part of ["https://e.com/a ", "[ https://e.com/a ", "[ https://e.com/a *b* ", "(www._", "www.\t", "a@", "a@b.cd &amp; ", "<a "]) {
      const start = performance.now();
      parseMarkdown(part.repeat(20_000 / part.length));
      assert.ok(performance.now() - start < 2000 * SLOWER, part);
    }
  });
});

describe("is fast for", () => {
  for (const [what, markdown] of Object.entries({
    "a long paragraph of rows without a table": `a|b\n${"-|-|-\n".repeat(10_000)}`,
    "many brackets that close nothing": "]".repeat(40_000),
  })) it(what, () => {
    const start = performance.now();
    parseMarkdown(markdown);
    assert.ok(performance.now() - start < 2000 * SLOWER);
  });
});

describe("blank lines at the end of indented code", () => {
  fixed([
    ["    a\n      \nb", `code("a") p("b")`],
    ["- a\n\n      b\n         \n    \t \n- c", `ul(li(p("a") code("b")) li(p("c")))`],
  ]);
  same([["    a  \n      \n    b\n  \nc", `code("a  \\n  \\nb") p("c")`]]);
});

describe("a hard break in the text of an image", () => {
  fixed([
    ["![a\\\nb](c)", `p(image[c]("a\\nb"))`],
    ["[![a  \n*b*](c)](d) e\\\nf", `p(link[d](image[c]("a\\nb")) " e" br() "f")`],
  ]);
});

describe("the text of a task can define a link with the name of a footnote, and the link comes first", () => {
  fixed([
    ["- [x] [^1]: b\n\n[^1]\n\n[^1]: a", `ul(li[x](def[^1]("b"))) p(ref[^1]("^1")) note(p("a"))`],
  ]);
  same([["- [^1]: b\n\n[^1]", `ul(li(note(p("b")))) p(footnoteReference())`]]);
});

describe("a footnote in the text of an image is one, unless it has a space before it", () => {
  same([["![^1]\n\n[^1]: a", `p("!" footnoteReference()) note(p("a"))`]]);
  fixed([["![ ^1]\n\n[^1]: a", `p("![ ^1]") note(p("a"))`]]);
});

describe("definitions, used or not", () => same([
  ["[注]: 请先停止", `def[注]("请先停止")`],
  ["[注]: 请先 停止", `p("[注]: 请先 停止")`],
  ["[//]: # (x)", `def[//]("#" "x")`],
  ["a\n\n> [b]: https://e.com/\n> c", `p("a") quote(def[b]("https://e.com/") p("c"))`],
  ["[a][b]\n\n[b]: https://e.com/", `p(ref[b]("a")) def[b]("https://e.com/")`],
  ["[a][b]", `p("[a][b]")`],
  ["a\n[b]: https://e.com/", `p("a\\n[b]: " link[https://e.com/]("https://e.com/"))`],
]));

describe("a mark at the start, old line ends, and NUL", () => same([
  ["a\0b\0", `p("a\ufffdb\ufffd")`],
  ["\ufeff# a", `h1("a")`],
  ["a\r\nb\rc\n\r\nd", `p("a\\nb\\nc") p("d")`],
  ["```\r\na\rb\r\n```", `code("a\\nb")`],
]));

describe("the rest of GFM", () => same([
  ["| a | b |\n| - | - |\n| `c\\|d` |", `table(row(cell("a") cell("b")) row(cell(code("c|d"))))`],
  ["*a* **b**  \n***\n[c](https://e.com/)", `p(em("a") " " strong("b")) hr() p(link[https://e.com/]("c"))`],
]));

describe("what cmark-gfm reads in another way than micromark", () => {
  const text = (markdown: string) => JSON.stringify(parseMarkdown(markdown).children, (key, value) => (key === "position" ? undefined : value));

  it("a line in code loses the spaces at its start", () => {
    assert.equal(text("a `b\n   c` d"), text("a `b c` d"));
    assert.equal(text("- a `b\n  c` d"), text("- a `b c` d"));
    assert.equal(text("`\n  a\n  `"), text("`a`"));
  });
  describe("a line without the `>` of its quote or the spaces of its item keeps those at its start", () => fixed([
    ["> a `b\n   c` d", `quote(p("a " code("b    c") " d"))`],
    ["- a `b\n c` d", `ul(li(p("a " code("b  c") " d")))`],
  ]));
  describe("a declaration in a line of text wants a space after its name", () => fixed([
    ["a <!DOCTYPE>", `p("a <!DOCTYPE>")`],
    ["a <!D1 b>", `p("a <!D1 b>")`],
  ]));
  describe("an entity between `<` and `>` is one, too", () => fixed([
    ["<https://e.com/?a&lt;b>", `p(link[https://e.com/?a<b]("https://e.com/?a<b"))`],
    ["<a!b@e.com>", `p(link[mailto:a!b@e.com]("a!b@e.com"))`],
  ]));
  describe("a tag loses the spaces at the start of its lines, but not in a line without the `>` of its quote", () => fixed([
    ["a <b\n     c>", `p("a " html("<b\\nc>"))`],
    ["> a <b\n   c>", `quote(p("a " html("<b\\n   c>")))`],
  ]));
  describe("a tag in a table has a `|` for `\\|`", () => fixed([["| <a b=\"\\|\"> |\n| - |", `table(row(cell(html("<a b=\\"|\\">"))))`]]));
  describe("a paragraph with a line of dashes that fits no row has no table", () => fixed([
    ["a\n-|-\n-|-", `p("a\\n-|-\\n-|-")`],
    ["|\n|-\n|-", `p("|\\n|-\\n|-")`],
  ]));
  describe("a line of dashes after 4 spaces is only text, and can be the first row", () => fixed([["a\n    |-\n|-", `p("a") table(row(cell("-")))`]]));
  describe("indented code that ends a quote or list can have more than one line", () => fixed([
    ["> # a\n    b\n\n    c\nd", `quote(h1("a")) code("b\\n\\nc") p("d")`],
    ["10.  # a\n    b\n    c", `ol10(li(h1("a"))) code("b\\nc")`],
  ]));
  it("a declaration in small letters is text", () => {
    assert.match(text("<!a>"), /"type":"text","value":"<!a>"/);
    assert.match(text("a <!a> b"), /"type":"text","value":"a <!a> b"/);
    assert.match(text("<!A>"), /"type":"html"/);
  });
});

describe("tasks, as cmark-gfm reads them", () => {
  const reads = (rows: Row[]) => rows.forEach(([markdown, expected]) => it(JSON.stringify(markdown), () => {
    const root = parseMarkdown(markdown);
    assert.equal(written(root), expected);
    checkPlaces(root, markdown);
  }));
  reads([
    ["- [x] a\n- [ ] ~~b~~\n- [X] c", `ul(li[x](p("a")) li[ ](p(del("b"))) li[x](p("c")))`],
    ["1. [x] a\n2) [ ] b", `ol1(li[x](p("a"))) ol2(li[ ](p("b")))`],
    ["- a\n  - [x] b", `ul(li(p("a") ul(li[x](p("b")))))`],
    ["- [ ] https://e.com/a", `ul(li[ ](p(link[https://e.com/a]("https://e.com/a"))))`],
    // The text of a paragraph, whatever it looks like, or a table.
    ["- [x] # a", `ul(li[x](p("# a")))`],
    ["- [x] | a |\n  | - |", `ul(li[x](table(row(cell("a")))))`],
    // Without text, and with a block in the next line.
    ["- [x] ", `ul(li[x]())`],
    ["- [x] \n  # a", `ul(li[x](h1("a")))`],
    ["- [x]", `ul(li(p("[x]")))`],
    ["- [x]\n  a", `ul(li(p("[x]\\na")))`],
    // Only spaces and tabs are left out.
    ["- [x]\fa", `ul(li[x](p("\\fa")))`],
    // Only one marker may stand before it, and any `[x]` in its line counts.
    ["> - [x] a", `quote(ul(li(p("[x] a"))))`],
    ["- - [x] a\n  - [x] b", `ul(li(ul(li(p("[x] a")) li[x](p("b")))))`],
    ["- [ ] a [x]", `ul(li[x](p("a [x]")))`],
    ["- [ ] a\n  [x]", `ul(li[ ](p("a\\n[x]")))`],
  ]);
});

it("a value without quotes can have a slash in it", () => {
  assert.equal(parseMarkdown("<a href=/x>\n**b**").children[0].type, "html");
  assert.deepEqual(everything(parseMarkdown("> x <a href=\n> b/c>")).map(({ type }) => type), ["root", "blockquote", "paragraph", "text", "html"]);
  assert.equal(parseMarkdown("<a b=c=d>").children[0].type, "paragraph");
  assert.deepEqual(everything(parseMarkdown("x <a href=https://e.com/>")).map(({ type }) => type), ["root", "paragraph", "text", "html"]);
});

it("a form feed or a vertical tab is a part of an address, and no space", () => {
  for (const sign of ["\f", "\v"]) {
    const [link] = (parseMarkdown(`https://e.com/${sign}a`).children[0] as Paragraph).children;
    assert.equal((link as Link).url, `https://e.com/${sign}a`);
    assert.deepEqual(everything(parseMarkdown(`a${sign}www.e.com`)).map(({ type }) => type), ["root", "paragraph", "text"]);
  }
});

it("an address of mail does not reach into the next cell of a table", () => {
  const cells = (row: string) => ((parseMarkdown(`| a | b |\n| - | - |\n${row}`).children[0] as Table).children[1].children).map(({ children }) => children.map(({ type }) => type));
  assert.deepEqual(cells("| <a!b|c@e.com> |"), [["text"], ["link", "text"]]);
  assert.deepEqual(cells("| <a!b\\|c@e.com> | d |"), [["link"], ["text"]]);
});

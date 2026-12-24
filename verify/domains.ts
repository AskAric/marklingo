// The Markdown the library is checked with: all of it, up to a size.

export type Domain<T> = { size: number; at: (index: number) => T };

/** What Markdown sources are put together from: every sign it reads specially, and whole pieces that take many. */
export const MARKDOWN = [..."*_~`[]()<>#-|\\\n !&>:a1.中，", "\n\n", "https://e.com/", "<br>", "<!-- x -->", "- [x] ", "| - |", "2. ", "<host>", "<b>", "</b>", "<sup>", "</sup>", "![i](https://e.com/i)"];

const FENCE = "```";
/** Every kind of node Markdown has, alone and in the others. */
export const DOCUMENTS = [
  "请先**停止**写入", "a *b* ~~c~~ `d e` ***f***", "见 [x y](https://e.com/a) https://e.com/b 完", "a\nb  \nc<br>d", "# t `c`\n\n## u **v**",
  "1. a\n2. b\n   - c\n   - d\n\n     e\n3. f", `1. a\n\n${FENCE}sh\nls\n${FENCE}\n\n2. b`, "- [x] a\n- [ ] b\n-", "> q **r**\n>\n> - s\n>\n> t",
  "| a | **b** |\n| - | :-: |\n| c `d` | [e](https://e.com/) |\n| f<br>g |", "a\n\n---\n\nb", "<host> x <br> y", `  ${FENCE}\n a\n\n b \n${FENCE}`,
  "**[a](https://e.com/)** [`b`](https://e.com/) [https://e.com/](https://e.com/)", "😀 é **a*b*c** x*y", "`a` `b` `a b` **`c`** a`b`", "- a\n\n  b\n- c\n\n\n1. d", "> a\n\n> b",
  "见 http://localhost:4000 和 **http://host:1/a** 与 http://h/a*b*", "[a b *c*](https://e.com/) [](https://e.com/x) [ ](https://e.com/y) [a<br>b\nc](https://e.com/z)",
  "[a](<https://e.com/a b[c]{d}|e^f\"g\\<h`i!j%zz%41%5b\\\\>)", "<BR> x <my_host-1/> </Host>", "<my-Host>", "**<host>** a", "- [x] \n\\https://e.com/", "a<br><br>b\n\\\n\\\n<br>c", "a\nb<br><br>**c**\n===", "[a<br><br>b](https://e.com/) `a`<br>`b`", "- a\n\n  b<br>\n\n  <br>c\n- d", "&nbsp;\u3000a&nbsp; b **&nbsp;c**\n&nbsp;\n`\u00a0d\u00a0 e\u00a0` [\u00a0](https://e.com/) [\u00a0f](https://e.com/)\n\n&nbsp;\n\n# &nbsp;", `1. r\n\n   ${FENCE}\n   x\n   ${FENCE}\n\n   a\n   b\n\n   c<br><br>d\n2. e`, "- [ ] \u00a0\n- \u00a0\n- [ ] \u00a0a", "a <!-- x --> b\n\n<!-- x -->\n\n1. c\n\n<!-- x\n\ny -->\n\nd\n\n2. e", "**[a b]** **[a]b[c]** *[中]*~~[1]~~ **a?** **a??**?", "`a\nb` `c\r\nd` e", "| a |\n| - |\n| b | c |", `${FENCE}\n\n  \n  a\n\n    b\n   \n  c\n${FENCE}`, `${FENCE}\n\ta\n\tb\n${FENCE}`, `${FENCE}\n    a\n  b\n${FENCE}`, `${FENCE}\n \ta\n  b\n${FENCE}\n\n${FENCE}\n${FENCE}`,
  "`a\\*b` `\\` `C:\\ d\\` **`a|b`** `|` `\\\\*` \\\\\\* \\\\s\\d", "| a |\n| - |\n| `b \\| c` d\\|e [f\\|g](https://e.com/) `\\*` |", "[[A-1] b](https://e.com/) [a|b [c]](https://e.com/) [`a|b\\*c`](https://e.com/)", "[a](https://e.com/) [|a|](https://e.com/)",
  // A link on symbols that need not be part of one, and a line of such symbols.
  "[\\[](https://e.com/)", "[\\]](https://e.com/)", "[\\|](https://e.com/)", "[[]](https://e.com/)", "*a*|*b*", "*a*[*b*]*c*",
  "[m](<mailto:a\"b\tc\u00a0d@e.com>)", "a\n\n<br> <BR/>\n\nb", "a\n\n<br>\n<BR/>\n\nb", "- a\n  - b\n\n  c", "- [x] <br>\n\n  ---\n- [ ] <br>\n\n  > q",
  "[a](<https://e.com/?q= b[c]{d}|e^f\"g\\<h`i!j%zz%zy&k=%41\\\\>)", "- [ ] ***\n- [x]     a\n- [x] *b*\n  c",
  // Where both comparisons believed the parser: bare addresses in Chinese text and brackets, unused addresses, comments, a mark at the start, old line ends.
  "(https://e.com/a)。", "见 https://e.com/a，执行**b**和`c`。", "见 https://e.com/a。[b](https://e.com/b)。", "**见 https://e.com/a**。b", "见 [https://e.com/a]。", "[https://e.com/a][1]", "https://e.com/a——b", "[www.e.com]&nbsp;b",
  "[注]: 请停止", "<!--> a -->", "<!-- a --!> b -->", "\ufeff见 <https://e.com/中>", "a\rb", `${FENCE}\ra\rb\r${FENCE}`, "`a  \\|b`",
  // Every sign, and some that are none, in formatting of its own.
  ...["*_-+^~{", "}[]|\\!?", "#():.%&@"].map(signs => [...signs].map(sign => `**\\${sign}** a`).join(" ")), "# a **b**<br>c", "1. a\n\n   b\n\n2) c", "a\u200b b `\u200bc `",
  "a ![b *c*](https://e.com/i!j) **![](<https://e.com/a b>)** d\n![e][1]\nf\n\n[1]: https://e.com/k", "- a\n  ![b](https://e.com/i)\n  c\n  d\n\n  e\n- ![b](https://e.com/i)\n- [x] ![b](https://e.com/i) c",
  "| **a** ![a](https://e.com/i) | b<br>![c](https://e.com/i) **d**<br>e |\n| - | - |\n| `f` ![a](https://e.com/i) | g |\n\n> a ![b](https://e.com/i)\n> c", "# ![a](https://e.com/i)", "[![a](https://e.com/i)](https://e.com/)", "![a](https://e.com/i \"b\")", "![a](b.png)",
  "<b>a</b> <STRONG >b</strong> <i>c</i><em>d</em> <s>e</s><del>f</del><strike>g</strike> <u>h *i*</u> <ins>中</ins>文", "H<sub>2</sub>O 10<sup>-3</sup> x<sup>[1]</sup> **y<sup>2+</sup>** <sup>[a](https://e.com/)</sup> [<sub>b</sub>](https://e.com/)",
  "<sup>a <u>b</u>\nc</sup> f<sup>(n)</sup> <u>+ -</u> <sup>+ -</sup>", "<kbd>Ctrl</kbd>+<kbd>C</kbd> <code>a|b &lt;c&gt;</code> x<samp> d </samp>y<tt>e</tt> **<code>f</code>**", "<b>a <i>b</b> c</i>", "<b/>d</b>", "<b x>e</b>", "<code>a<b>b</b></code>", "<code>a\nb</code>", "<sup>a<sub>b</sub></sup>", "<sub>a<sub>b</sub></sub>", "x<sup>`c` d</sup>", "<b>\n\na\n\n</b>", "a <b>b\n\nc</b>",
];

/** Every Markdown source of exactly `length` symbols. */
export function sources(symbols: string[], length: number): Domain<string> {
  return { size: symbols.length ** length, at: index => word(symbols, length, index) };
}

function word(symbols: string[], length: number, index: number): string {
  let out = "";
  for (let i = 0; i < length; i++) {
    out = symbols[index % symbols.length] + out;
    index = Math.floor(index / symbols.length);
  }
  return out;
}

/** Characters Jira or Markdown reads specially, and one of each kind that they do not. */
export const WIDE = [..."*_-+^~{}[]|\\!?#():;&<>`.\"'=/% aD1中，😀\u00a0"];
export const NARROW = [..."*_-{}[]|\\!`(:/~#> a1中，"];

/** Where a text can stand. What touches it matters, so most places come with neighbours. */
const PLACES: ((text: string) => string)[] = [
  s => `a ${s} b`, s => `${s}\n${s}`, s => `中${s}文`, s => `**${s}**`, s => `a**${s}**b`, s => `中**${s}**文`, s => `*${s}* ~~${s}~~`, s => `***${s}*** b`, s => `**a**${s}*b*`,
  s => `a \`${s}\` b`, s => `\`a\`${s}\`b\``, s => `[${s}](https://e.com/a)`, s => `a[${s}](https://e.com/a)b`, s => `**[${s}](https://e.com/a)**`,
  s => `https://e.com/${s}`, s => `a [x](https://e.com/${s}) b`, s => `a [x](<https://e.com/?q=${s}>) b`, s => `http://host:1/${s} b`, s => `<${s}>`,
  s => `## ${s}`, s => `- ${s}\n- b`, s => `1. a\n   ${s}\n2. b`, s => `- [ ] ${s}`, s => `> ${s}`, s => `${FENCE}\n${s}\n${FENCE}`, s => `- a\n\n  ${FENCE}\n  ${s}\n  ${FENCE}`,
  s => `| ${s} | b |\n| - | - |\n| c | d |`, s => `| a | b |\n| - | - |\n| ${s} | d] e |`, s => `| a |\n| - |\n| **${s}** |`, s => `| a |\n| - |\n| \`${s}\` |`, s => `| a |\n| - |\n| [${s}](https://e.com/) |`,
  s => `a<sup>${s}</sup> **<sub>${s}</sub>**`, s => `<u>${s}</u>b <code>${s}</code>`, s => `a ![${s}](https://e.com/${s}) b`,
];

/** Every text of exactly `length` symbols, in every place. */
export function texts(symbols: string[], length: number): Domain<string> {
  const { size, at } = sources(symbols, length);
  return { size: size * PLACES.length, at: index => PLACES[index % PLACES.length](at(Math.floor(index / PLACES.length))) };
}

const CODE = [" ", "\n", "\t", "a", "\\", "*", "|", "[", "`", "{", "}", "{code}", "{noformat}", "{quote}", "{code:sql}"];
const CODE_PLACES: ((code: string) => string)[] = [s => s, s => `a\n\n${s}\n\nb`, s => `- a\n${indent(s, "  ", "  ")}\n- b`, s => indent(s, "> ", "> ")];

/** Every code block of exactly `length` symbols, in every kind of block. */
export function codes(length: number): Domain<string> {
  const { size, at } = sources(CODE, length);
  return { size: size * CODE_PLACES.length, at: index => CODE_PLACES[index % CODE_PLACES.length](`~~~~${index % 3 ? "sql" : ""}\n${at(Math.floor(index / CODE_PLACES.length))}\n~~~~`) };
}

const WORDS = ["a", "中", " ", ", ", "`c`", "https://e.com/a", "![i](https://e.com/i)", "<b>", "</b>", "<host>", "<br>", "\n", "[^1]", "\\*", "x\\|y", "`\\*`"];
const AROUND: ((line: string) => string)[] = [s => `**${s}**`, s => `*${s}*`, s => `~~${s}~~`, s => `<u>${s}</u>`, s => `<sup>${s}</sup>`, s => `[${s}](https://e.com/b)`];
const LINES: ((line: string) => string)[] = [s => s, s => `# ${s.replaceAll("\n", " ")}`, s => `- ${s.replaceAll("\n", "\n  ")}`, s => `> ${s.replaceAll("\n", "\n> ")}`, s => `| ${s.replaceAll("\n", " ")} |\n| - |\n| ${s.replaceAll("\n", " ")} |`];

/** Every line of exactly `size` words and formats around them, in every kind of block. */
export function lines(size: number): Domain<string> {
  const all = phrases(size);
  return { size: all.length * LINES.length, at: index => LINES[index % LINES.length](all[Math.floor(index / LINES.length)]) + (all[Math.floor(index / LINES.length)].includes("[^1]") ? "\n\n[^1]: n" : "") };
}

function phrases(size: number): string[] {
  if (size === 0) return [""];
  const out: string[] = [];
  for (let first = 1; first <= size; first++) {
    const heads = first === 1 ? WORDS : phrases(first - 1).flatMap(inner => AROUND.map(around => around(inner)));
    for (const head of heads) for (const tail of phrases(size - first)) out.push(head + tail);
  }
  return out;
}

const LEAVES = ["a", "a\nb", "# h", `${FENCE}sql\nc\n${FENCE}`, "---", "| a | b |\n| - | - |\n| c | d |", "<br>", "<div>\nx\n</div>", "    c", "![i](https://e.com/i)"];
const indent = (text: string, first: string, rest = " ".repeat(first.length)) => first + text.replaceAll("\n", `\n${rest}`);

/** Every document of exactly `size` blocks and items. */
export function documents(size: number): Domain<string> {
  const all = blocks(size);
  return { size: all.length, at: index => all[index] };
}

const known = new Map<number, string[]>();
function blocks(size: number): string[] {
  const done = known.get(size);
  if (done) return done;
  const out: string[] = [];
  for (let first = 1; first <= size; first++) {
    const heads = first === 1 ? LEAVES : [
      ...blocks(first - 1).map(inner => indent(inner, "> ", "> ")),
      ...items(first).flatMap(list => [list.map(item => indent(item, "- ")), list.map((item, i) => indent(item, `${i + 1}. `)), list.map((item, i) => indent(item, `${i + 3}. `)), list.map(item => indent(item, "- [x] ", "  "))].map(list => list.join("\n"))),
    ];
    const tails = first === size ? [""] : blocks(size - first).map(tail => `\n\n${tail}`);
    for (const head of heads) for (const tail of tails) out.push(head + tail);
  }
  known.set(size, out);
  return out;
}

/** Items, each costing one on top of what is in it. */
function items(size: number): string[][] {
  const out: string[][] = [];
  for (let first = 2; first <= size; first++) {
    const tails = first === size ? [[]] : items(size - first);
    for (const content of blocks(first - 1)) for (const tail of tails) out.push([content, ...tail]);
  }
  return out;
}

/** What can stand above another block. Some take in the line after them, or are ended by it. */
const ABOVE = ["a", "a **b", "a `b", "# a", "- a", "1. a", "- [ ] a", "- a\n  - b", "1. a\n   - b", "> a", "> - a", `${FENCE}\na\n${FENCE}`, "    a", "| a | b |\n| - | - |\n| c | d |", "---", "<div>", "<!-- a", "![a](https://e.com/i)"];
/** What can stand below one, much of it more than a line. Code has lines that are indented, empty, or look like Markdown. */
const BELOW = [
  "b", "b\nc", "b** c", "b` c", "# b", "- b", "* b", "- b\n- c", "- b\n  - c", "1. b", "2. b", "2. b\n3. c", "- [x] b", "> b", "> b\n> c", "| b | c |", "| b | c |\n| - | - |\n| d | e |", "---", "===", "<br>", "</div>", "-->", "![b](https://e.com/i)", "[1]: https://e.com/",
  `${FENCE}\nb\n${FENCE}`, `${FENCE}sql\nb\n  c\nd\n${FENCE}`, `${FENCE}\nb\n\nc\n${FENCE}`, `${FENCE}\n- b\n# c\n${FENCE}`, `~~~\n${FENCE}\n~~~`, `${FENCE}\nb`, `${FENCE}\n${FENCE}`,
];
const INDENTS = ["", " ", "  ", "   ", "    ", "     ", "      ", "\t"];
/** What is indented: all lines, only the first one, or all but the first one. People and models do each of these. */
const INDENTED: ((text: string, by: string) => string)[] = [(s, by) => indent(s, by, by), (s, by) => by + s, (s, by) => indent(s, "", by)];
const AROUND_BOTH: ((text: string) => string)[] = [s => s, s => indent(s, "> ", "> "), s => indent(s, "- "), s => indent(s, "1. ")];

/** Every two blocks next to each other, with and without an empty line between them, the second one indented in every way. */
export function neighbours(): Domain<string> {
  const all = new Set<string>();
  for (const around of AROUND_BOTH) for (const above of ABOVE) for (const below of BELOW) for (const by of INDENTS) for (const indented of INDENTED) {
    for (const gap of ["\n", "\n\n"]) for (const after of ["", "\nz"]) all.add(around(above + gap + indented(below, by) + after));
  }
  const list = [...all];
  return { size: list.length, at: index => list[index] };
}

/** What Jira lacks, or has only in part, and what it may stand next to: in a line, and as a block. */
const GAPS_IN_LINE = [
  "a", "**b**", "`c`", "**`c`**", "`|`", "`\\`", "**+**", "<u>_</u>", "[`c`](https://e.com/)", "[[a]](https://e.com/)", "[a](https://e.com/ \"t\")", "[a](b.md)", "[a](javascript:b)", "[a](tel:1)", "ftp://e.com/a", "ftps://e.com/a", "http://h:1/a", "http://a_b/c", "www.e.com", "b@e.com",
  "![i](https://e.com/i)", "![i|j](https://e.com/i)", "![i](https://e.com/i \"t\")", "![i](i.png)", "<host>", "<kbd>K</kbd>", "<b x>", "<!-- x -->", "<br>", ":tada:", "@me", "#1", "$a^2$", "[^1]", "[a][1]", "[x]",
];
const GAPS_IN_BLOCKS = [
  "a", "# a", "- [ ] a", "- [x] a\n  - [ ] b", "- a\n  1. b", "1. a", "2. b", "3. c", "0. a", "> [!NOTE]\n> a", "> # a", "- # a", "> ---", "| a |\n| :-: |\n| b |", "| a |\n| - |", "<details>\n<summary>a</summary>\n\nb\n\n</details>", "[a]: https://e.com/ \"t\"", "[^1]: n", "***",
  ...["", "text", "sql", "sh", "yaml", "mermaid"].map(language => `${FENCE}${language}\na\n${FENCE}`), ...["  a", "  a\nb", "a\n  b", "\na\n", "", "{code}", "{noformat}"].map(code => `${FENCE}sql\n${code}\n${FENCE}`),
];
const GAP_PLACES: ((text: string) => string)[] = [s => s, s => indent(s, "> ", "> "), s => indent(s, "- "), s => indent(s, "2. "), s => indent(s, "- [x] ")];
const SIDES = ["-", ":-", ":-:", "-:"];

/** Every two of these next to each other in every kind of block, and every alignment of three columns. */
export function gaps(): Domain<string> {
  const pairs = (all: string[], between: string[]) => all.flatMap(one => all.flatMap(other => between.map(gap => one + gap + other)));
  const inLine = pairs(GAPS_IN_LINE, ["", " ", "\n"]);
  const inCells = pairs(GAPS_IN_LINE, ["", " ", " | "]).map(text => text.replaceAll("`|`", "`\\|`").replaceAll("i|j", "i\\|j"));
  const all = [
    ...[...inLine, ...pairs(GAPS_IN_BLOCKS, ["\n\n", "\n"])].flatMap(text => GAP_PLACES.map(place => place(text))),
    ...inLine.filter(text => !text.includes("\n")).map(text => `# ${text}`),
    ...inCells.map(text => `| a | b |\n| - | :-: |\n| ${text} |`),
    ...SIDES.flatMap(one => SIDES.flatMap(two => SIDES.map(three => `| a | b | c |\n| ${one} | ${two} | ${three} |\n| **d** |\n| e | f | g |`))),
  ];
  return { size: all.length, at: index => (all[index].includes("[^1]") && !all[index].includes("[^1]:") ? `${all[index]}\n\n[^1]: n` : all[index]) + (all[index].includes("[1]") ? "\n\n[1]: https://e.com/ \"t\"" : "") };
}

const STARTS = ["", "  ", "    ", "> ", "- "];
const RESTS = ["", "  ", "a", "# b", "- c", "2. d", "> e", "| f |", "| - |", "|", "<br>", "---", FENCE, "[g]: h", "[^1]: n"];

/** Every document of exactly `length` lines, each a start and what comes after it: what ends a block, and what goes on with it. */
export function shortLines(length: number): Domain<string> {
  const { size, at } = sources(STARTS.flatMap(start => RESTS.map(rest => `${start}${rest}\n`)), length);
  return { size, at: index => at(index).slice(0, -1) };
}

/** The signs of emphasis, and what decides next to them if they open or close it. */
export const EMPHASIS = [..."*_~a中 .，→"];

const BEFORE_ADDRESS = ["", "a", "中", "_", "(", "["];
const ADDRESSES = ["https://e", "HTTP://e", "ftp://e", "www.e", "WWW.e", "e@e", "mailto:e@e"];
const IN_ADDRESS = [..."a中._-+/@&;()[]~*!\"'<|\\ ，。→", ".com", "&amp;"];

/** Every address with exactly `length` signs after its first letter, and what may stand before it. */
export function addresses(length: number): Domain<string> {
  const { size, at } = sources(IN_ADDRESS, length);
  const starts = BEFORE_ADDRESS.flatMap(before => ADDRESSES.map(address => before + address));
  return { size: size * starts.length, at: index => starts[index % starts.length] + at(Math.floor(index / starts.length)) };
}

/** Signs of emphasis in the text of a link and of an image, where a `]` is next to them. */
export function linked(length: number): Domain<string> {
  const { size, at } = sources(EMPHASIS, length);
  return { size: size * 2, at: index => `${index < size ? "" : "!"}[${at(index % size)}](x)` };
}

const IN_LONG_TEXTS = [
  ..."*_~*_~*_~a中é1 .，—()→€$\"[`\\\n\t\u00a0", "😀", "**", "__", "~~", "***", "~~~", "****", "\\*", "`c`", "![", "](x)", "](x)", "<b>", "&amp;", "<https://e.com>",
];

/** Texts of 4 to 15 signs. They are too many to try them all, so this takes some by chance, but always the same ones. */
export function longTexts(size: number): Domain<string> {
  return {
    size,
    at: index => {
      let seed = index;
      // Mulberry32.
      const below = (limit: number) => {
        seed = (seed + 0x6d2b79f5) | 0;
        let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) % limit;
      };
      return Array.from({ length: 4 + below(12) }, () => IN_LONG_TEXTS[below(IN_LONG_TEXTS.length)]).join("");
    },
  };
}

/** What the parsers read in different ways, and what is too long or too seldom for the other domains. */
export const RARE = [
  "a\n    | b |\n| - |", "a\n<br>\n| - |", "\\\n| - |", "a\n| - |\n|\nb", "| a |\n| - |\n    |", "> | a |\n> | - |\n| b |\n| - |", "- | a |\n  | - |\n| b |\n| - |",
  "> # a\n    b\n    c", "- # a\n\n    b\n    c", "    a\n      \nb", "-\n  \n  a", "*\n\n\n*",
  "[^1]: n\n    [^2]: m\n    # b", "[^1]: n\n  \n    a", "> [^1]: n\n>\n>     a", "[^1]: n\n    ```\n  ", "[^a\u00a0b]: n\n\n[^a\u00a0b]",
  "[![[a](x)](y)](z)", "![a\\\nb](x)", "a \t  \nb", "**a*b****", "**A→**中", "*a~*~b", "```a b \n```",
  "\u00a0www.a.b", "www.a\\_b.c d", "https://中_b.com", "https://→", "www.a_b.1.2.3.4.5.6.7.8.9.10.c", "a@b.c@d", "mailto:a@b@c.d", "_mailto:a@b.c", "xmpp:a@b.c/d", "MAILTO:a@b.c",
];

/** Everything that decides whether an item is a task, and a done one: each of these next to each other one. */
const TASK_PARTS = [
  ["", " ", "\t", "> ", "- ", "a\n", "- a\n  ", "- > a\n  ", "- a\n\n  "],
  ["-", "+", "*", "1.", "1)", "10.", "123)"],
  [" ", "  ", "    ", "     ", "\t", " \t", ""],
  ["[ ]", "[x]", "[X]", "[]", "[y]", "[\t]", "\\[x]"],
  [" ", "  ", "\t", "\v", "\f", "\n", ""],
  ["", "a", "# a", "a [x]", "a [X]", "a x]", "a\n  [x]", "\n  # b", "\n\n  b", "\nb", "| a |\n  | - |", "```\n  b", "[b]: c"],
];
export const tasks = (): Domain<string> => ({
  size: TASK_PARTS.reduce((size, { length }) => size * length, 1),
  at: index => TASK_PARTS.reduceRight(([text, rest], parts) => [parts[rest % parts.length] + text, Math.floor(rest / parts.length)] as [string, number], ["", index] as [string, number])[0],
});

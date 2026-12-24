// Checks docs/ against the library: every example is run. After a change to the output,
// UPDATE_DOCS=1 node --test test/docs.test.ts writes the new one.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";
import { check } from "../src/adf/schema.ts";
import { APPROXIMATED } from "../src/converter/reasons.ts";
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToMarkdown } from "../src/index.ts";
import type { AdfMark, AdfNode, Difference, Warning } from "../src/index.ts";
import type { Check } from "../verify/check.ts";
import { GAPS } from "../verify/gaps.ts";
import { readWiki } from "./jira.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const docs = join(root, "docs");
const read = (page: string) => readFileSync(join(docs, page), "utf8");
/** The pages after the first one, docs/index.md. */
const PAGES = ["getting-started.md", "correctness.md", "compatibility/markdown-to-jira.md", "compatibility/jira-to-markdown.md", "scope-and-limits.md"];
const LLMS = "public/llms.txt";
const fileOf = (name: string) => `${name}.md`;
/** In the order in which llms-full.txt has them. */
const ALL = [LLMS, ...PAGES];
const FULL = "public/llms-full.txt";
/** Too long to be read in docs/: what the library makes of each feature, word for word. */
const EXAMPLES = "../test/examples.md";

/** Where the examples are checked and run. */
const files = mkdtempSync(join(tmpdir(), "marklingo-docs-"));
mkdirSync(join(files, "run"));
writeFileSync(join(files, "package.json"), '{ "type": "module" }');
after(() => rmSync(files, { recursive: true }));

function tsc(...args: string[]) {
  try {
    execFileSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), ...args], { cwd: root, encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    assert.fail((error as { stdout: string }).stdout);
  }
}

/** The types as they are published. */
const types = join(files, "types");
tsc("-p", "tsconfig.json", "--declaration", "--emitDeclarationOnly", "--outDir", types);

/* Examples: what becomes of Markdown in Jira, or of something from Jira in Markdown, and what is reported. */

/** A block. If it is an output, the line before says what of, and what is reported about it. */
const BLOCK = /(?:^(REST v[23]|Markdown)\. .*\n\n)?^(`{3,})([\w.]+)\n([^]*?)^\2$/gm;

/** Writes each output anew. It is of the last block that is no output itself. */
function withOutputs(page: string): string {
  let input = { language: "", source: "", hasOutput: true };
  const expectOutput = () => assert.ok(input.hasOutput, `Its output needs a line "REST v2. ", "REST v3. " or "Markdown. " before it:\n${input.source}`);
  const written = page.replace(BLOCK, (block, output: string | undefined, _fence, language: string, body: string) => {
    if (!output) {
      if (!["markdown", "jira", "json"].includes(language)) return block;
      expectOutput();
      input = { language, source: body.replace(/\n$/, ""), hasOutput: false };
      return block;
    }
    input.hasOutput = true;
    return `${output}. ${outputOf(output, input.source, input.language)}`;
  });
  expectOutput();
  return written;
}

function outputOf(output: string, source: string, language: string): string {
  if (output === "REST v2") {
    const { wiki, warnings } = markdownToWiki(source);
    return `${reported(warnings)}\n\n${fenced("jira", wiki)}`;
  }
  if (output === "REST v3") {
    const { adf, warnings } = markdownToAdf(source);
    return `${reported(warnings)}\n\n${fenced("json", pretty(adf.content))}`;
  }
  const { markdown, warnings } = language === "jira" ? wikiToMarkdown(source) : fromAdf(JSON.parse(source));
  return `${reported(warnings)}\n\n${fenced("markdown", markdown)}`;
}

/** An example has to be something that Jira could have. */
function fromAdf(content: AdfNode[]): { markdown: string; warnings: Warning[] } {
  const document = { type: "doc", version: 1, content } as const;
  check(document);
  return adfToMarkdown(document);
}

function reported(warnings: (Warning | Difference)[]): string {
  const about = (one: Warning | Difference) => ("line" in one ? `line ${one.line}` : `\`${one.source.replaceAll("\n", " ")}\``);
  const said = Map.groupBy(warnings, ({ kind }) => kind);
  return [...said].map(([kind, some]) => `In \`warnings\`, \`${kind}\`: ${some.map(one => `${one.reason} (${about(one)})`).join(", ")}.`).join(" ") || "Nothing is reported.";
}

function fenced(language: string, code: string): string {
  const longest = Math.max(2, ...(code.match(/^`+/gm) ?? []).map(fence => fence.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${code}\n${fence}`;
}

/** JSON with everything on one line that fits there. */
function pretty(value: unknown, indent = ""): string {
  const line = JSON.stringify(value);
  if (typeof value !== "object" || value === null || indent.length + line.length <= 100) return line;
  const inside = `${indent}  `;
  const [open, close] = Array.isArray(value) ? "[]" : "{}";
  const parts = Array.isArray(value) ? value.map(one => pretty(one, inside)) : Object.entries(value).map(([key, one]) => `${JSON.stringify(key)}: ${pretty(one, inside)}`);
  return `${open}\n${parts.map(part => inside + part).join(",\n")}\n${indent}${close}`;
}

/* Examples of TypeScript: each is a file. What it prints stands after it. */

const CODE = /^```ts\n([^]*?)^```$(?:\n\nPrints:\n\n(`{3,})text\n[^]*?^\2$)?/gm;

async function withPrinted(page: string, name: string): Promise<string> {
  const outputs: string[] = [];
  for (const [i, [, code]] of [...page.matchAll(CODE)].entries()) {
    outputs.push(await run(save(code, `${basename(name)}-${i}.ts`)));
  }
  return page.replace(CODE, (_, code: string) => {
    const printed = outputs.shift();
    return `\`\`\`ts\n${code}\`\`\`${printed ? `\n\nPrints:\n\n${fenced("text", printed)}` : ""}`;
  });
}

/** Two copies: one for the compiler, as a reader has it, and one to run, which finds the library here. */
function save(code: string, name: string): string {
  writeFileSync(join(files, name), code);
  const file = join(files, "run", name);
  writeFileSync(file, code.replaceAll('from "marklingo"', `from "${pathToFileURL(join(root, "src/index.ts")).href}"`));
  return file;
}

async function run(file: string): Promise<string> {
  const { log, warn } = console;
  const lines: string[] = [];
  console.log = console.warn = (...args) => void lines.push(format(...args));
  try {
    await import(pathToFileURL(file).href);
  } finally {
    Object.assign(console, { log, warn });
  }
  return lines.join("\n");
}

/* The declarations of what the library exports. */

const SIGNATURES = /^(From `"marklingo"`.*\n\n```d\.ts\n)[^]*?^```$/gm;
const DECLARATION = /^(?:\/\*\*(?:(?!\*\/)[^])*\*\/\n)?export (?:declare function|type) (\w+)(?:[^;\n]*\{\n[^]*?^\}.*;|.*;)$/gm;

const declared = (file: string) => readFileSync(join(types, file), "utf8");
const declarationsIn = (file: string) => [...declared(file).matchAll(DECLARATION)].map(([declaration, name]): [string, string] => [name, declaration]);

function exportsOf(file: string): Set<string> {
  const listed = [...declared(file).matchAll(/^export (?:type )?\{(.*?)\}/gm)].flatMap(([, names]) => names.match(/\w+/g) ?? []);
  return new Set([...listed, ...declarationsIn(file).map(([name]) => name)]);
}

function withSignatures(page: string): string {
  const all = new Map(globSync("**/*.d.ts", { cwd: types }).flatMap(declarationsIn));
  const isType = (name: string) => /^[A-Z]/.test(name);
  return page.replace(SIGNATURES, (_, before: string) => {
    const exported = exportsOf("index.d.ts");
    const names = new Set([...exported].sort((a, b) => Number(isType(a)) - Number(isType(b))));
    // Also the types they mention. A loop over a set visits what is added on the way.
    for (const name of names) for (const [type] of all.get(name)!.matchAll(/\b[A-Z]\w+/g)) if (all.has(type)) names.add(type);
    const declarations = [...names].map(name => (exported.has(name) ? all.get(name)! : all.get(name)!.replace(/^export /m, "")));
    return `${before}${declarations.join("\n")}\n\`\`\``;
  });
}

/* What nobody has tried on a live site: the list in test/live.test.ts. */

const NOT_TRIED = /(No live Jira comment has used\nthem yet:\n\n)(?:- .*\n)+/;

function withNotTried(page: string): string {
  const [, list] = /^const NOT_TRIED\b.*\n([^]*?)^\};$/m.exec(readFileSync(join(root, "test/live.test.ts"), "utf8"))!;
  const names = [...list.matchAll(/^ {2}"(.+?)": \[/gm)].map(([, name]) => name);
  return page.replace(NOT_TRIED, (_, before: string) => before + names.map(name => `- ${name[0].toUpperCase()}${name.slice(1)}\n`).join(""));
}

describe("examples", () => {
  const same = (page: string, right: string) => {
    if (process.env.UPDATE_DOCS) writeFileSync(join(docs, page), right);
    else assert.equal(existsSync(join(docs, page)) ? read(page) : "", right);
  };

  for (const page of ["index.md", ...ALL]) it(page, async () => same(page, withNotTried(withSignatures(await withPrinted(withOutputs(read(page)), page)))));

  it("README.md", async () => same("../README.md", await withPrinted(read("../README.md"), "README")));

  it("test/examples.md", async () => same(EXAMPLES, await withPrinted(withOutputs(read(EXAMPLES)), "examples")));

  // Needs the files that the tests above have saved.
  it("have the right types", () => {
    const options = {
      module: "nodenext", target: "es2023", strict: true, verbatimModuleSyntax: true, allowImportingTsExtensions: true, noEmit: true, skipLibCheck: true,
      types: ["node"], typeRoots: [join(root, "node_modules/@types")], paths: { marklingo: [join(types, "index.d.ts")] },
    };
    writeFileSync(join(files, "tsconfig.json"), JSON.stringify({ compilerOptions: options, include: ["*.ts"] }));
    tsc("-p", files);
  });

  it("llms-full.txt", () => same(FULL, inOneFile()));
});

/** All pages. Their links lead to a place in the same file. */
function inOneFile(): string {
  const pages = ALL.map(page => read(page).trim()
    .replaceAll(/\]\((?:compatibility\/)?(getting-started|correctness|markdown-to-jira|jira-to-markdown|scope-and-limits)\.(?:md|html)(#[^)]+)?\)/g, (_, page: string, anchor = `#${page}`) => `](${anchor})`));
  return `<!-- The whole documentation of marklingo in one file. It is made from the other files, so do not change it here. -->\n\n${pages.join("\n\n")}\n`;
}

/* The table of features. */

const table = (cell: string) => `| A | B |\n| - | - |\n| ${cell} | c |`;

/** Markdown for each row of the table of features. */
const FEATURES: Record<string, string[]> = {
  "Paragraphs and line breaks": ["a\nb\\\nc\n\nd"],
  Headings: ["# a\n\n###### b"],
  "Bold, italics, strikethrough": ["**a** *b* ~~c~~ ***d***"],
  "Symbols in bold, italics, strikethrough": ["**a*b**", "~~a-b (c)~~"],
  "Code in a line": ["a `b`"],
  "Bold, italic or struck code": ["**`a`**", "a *b `c`*", "~~`a`~~"],
  "Backslash before a symbol in code": ["`a\\*b`", "`a\\`"],
  "Code blocks": ["```sql\nSELECT 1;\n```", "    a"],
  "Empty lines around the code in a code block": ["```\n\na\n\n```"],
  "Language of a code block that Jira does not know": ["```mermaid\na\n```", "```sql\n{code}\n```"],
  "Code block with all lines indented": ["```\n  a\n  b\n```"],
  "Code block with an indented first line": ["```\n  a\nb\n```"],
  "Bulleted, numbered and nested lists": ["- a\n  1. b\n     - c\n- d", "1. a\n2. b"],
  "Numbered list that starts late": ["3. a"],
  "Numbered list that goes on after other text": ["1. a\n\nb\n\n2. c", "1. a\n\n```\nb\n```\n\n2. c"],
  "Paragraph after a nested list": ["- a\n  - b\n\n  c"],
  "List more than 20 levels deep": [Array.from({ length: 21 }, (_, i) => `${"  ".repeat(i)}- a`).join("\n")],
  "Task lists": ["- [ ] a\n- [x] b"],
  Quotes: ["> a\n>\n> - b"],
  Tables: [table("a"), table("a \\| b")],
  "Table with more than 524,288 missing cells": [`${"| a ".repeat(1000)}|\n${"| - ".repeat(1000)}|\n${"| b |\n".repeat(525)}`],
  "Column alignment": [table("a").replace("| - | - |", "| - | -: |"), table("a").replace("| - | - |", "| :-: | - |")],
  "Vertical bar in code in a table": [table("`a \\| b`")],
  Rules: ["a\n\n---\n\nb"],
  "Heading in a quote or list": ["> # a", "- # a"],
  "Quote in a quote or list": ["> > a", "- > a"],
  "Table in a quote or list": [table("a").replace(/^/gm, "> "), `- x\n\n${table("a").replace(/^/gm, "  ")}`],
  "Rule in a quote or list": ["> ---", "- a\n\n  ---"],
  "Links and bare addresses": ["[a](https://e.com/) https://e.com/ <https://e.com/> [b](tel:1) ftp://e.com/a"],
  "Code in a link": ["[`a`](https://e.com/)"],
  "Brackets or vertical bar in the text of a link": ["[a [b]](https://e.com/)", "[a | b](https://e.com/)"],
  "Address with an underscore in the host name": ["a http://my_host/b c"],
  "Title of a link or image": ['[a](https://e.com/ "b")', '![a](https://e.com/a.png "b")'],
  "Link without a full address": ["[a](/b)", "[a](#b)", "[a](javascript:b)", "[a](sms:1)"],
  "Image on a line of its own": ["![a](https://e.com/a.png)", "a\n\n![b](https://e.com/a.png)\n\nc"],
  "Image next to text": ["a ![b](https://e.com/a.png) c"],
  "Signs in the description of an image": ["![a, b](https://e.com/a.png)", "![a | b!](https://e.com/a.png)"],
  "Image in a heading or link": ["# ![a](https://e.com/a.png)", "[![a](https://e.com/a.png)](https://e.com/)"],
  Footnotes: ["a[^1]\n\n[^1]: b"],
  "Line breaks written as HTML": ["a<br>b<br/>c"],
  "Pairs of simple HTML tags": ["<b>a</b> <i>b</i> <s>c</s> <u>d</u> e<sub>f</sub> g<sup>h</sup> <code>i</code>"],
  "HTML comments and unused link definitions": ["a <!-- b --> c", "a\n\n[note]: stop", "[//]: # (a)"],
  "Collapsed sections": ["<details>\n<summary>a</summary>\n\nb\n\n</details>"],
  "Other HTML and placeholders": ['<abbr title="a">b</abbr>', "<table><tr><td>a</td></tr></table>", "a <host>"],
};

const SIGNS: Record<string, string> = { "✓": "same", "≈": "close", "✗": "no" };

describe("the features", () => {
  const verdict = ({ warnings }: { warnings: Difference[] }) => (warnings.some(({ kind }) => kind === "unsupported") ? "no" : warnings.length > 0 ? "close" : "same");
  const SPAN = /(`+)( ?)(.+?)\2\1(?!`)/g;
  /** What the lines of a cell say, without the signs that make them code. */
  const typed = (lines: string[]) => lines.map(line => line.replaceAll(SPAN, "$3")).join("\n");
  const cellIn = (feature: string, example: string) => (feature.endsWith(" in a table") ? `| A |\n| - |\n| ${example.replaceAll("|", "\\|")} |` : example);
  /** A comment in the way the page writes it: `code`, **bold**, links, and the numbers of a list. Without spaces. */
  const written = (node: AdfNode, plain: boolean): string => {
    const inside = (node.content ?? []).map((child, i) => (node.type === "orderedList" ? `${i + 1}.` : "") + written(child, plain)).join("");
    if (node.type === "tableHeader") return "";
    if (node.type === "media") return `(image:${node.attrs?.alt})`.replaceAll(" ", "");
    if (node.type === "codeBlock" && !plain) return node.content!.map(({ text }) => text!.split("\n").map(line => `\`${line}\``).join("")).join("").replaceAll(/\s/g, "");
    if (node.type !== "text") return inside;
    const has = (type: string) => node.marks?.find(mark => mark.type === type);
    const text = plain ? node.text! : has("code") ? `\`${node.text}\`` : has("strong") ? `**${node.text}**` : has("link") ? `[${node.text}](${has("link")!.attrs!.href})` : node.text!;
    return text.replaceAll(/\s/g, "");
  };
  const page = read("compatibility/markdown-to-jira.md");
  const same = [...page.split("\n## Works in v2 and v3\n")[1].split("\n## ")[0].matchAll(/^- ([^:\n]+)/gm)].map(([, feature]) => ({ feature, example: undefined, verdicts: ["same", "same"] }));
  const others = [...page.matchAll(/^\| (.+) \| ([≈✗]) \| ([✓≈✗]) \| (.+)<br \/>\*.+\* \|$/gm)].map(([, first, v2, v3, last]) => {
    const [feature, ...example] = first.replaceAll("\\|", "|").split("<br />");
    return { feature, example: example.length > 0 ? cellIn(feature, typed(example)) : undefined, verdicts: [SIGNS[v2], SIGNS[v3]], result: last.replaceAll("\\|", "|").split("<br />") };
  });
  const features = [...same, ...others];

  it("are all there once", () => assert.deepEqual(features.map(({ feature }) => feature).sort(), Object.keys(FEATURES).sort()));

  it("come with an example of every way to be approximated", () => assert.deepEqual(Object.values(APPROXIMATED).filter(reason => !read(EXAMPLES).includes(`${reason} (line `)), []));

  for (const { feature, example, verdicts } of features) {
    it(feature, () => {
      for (const markdown of [...FEATURES[feature], ...(example ? [example] : [])]) {
        assert.deepEqual([verdict(markdownToWiki(markdown)), verdict(markdownToAdf(markdown))], verdicts, markdown);
      }
    });
  }

  it("show what the comment looks like", () => {
    const described = others.filter(({ result }) => /^The /.test(result[0])).map(({ feature }) => feature);
    assert.deepEqual(described, ["List more than 20 levels deep", "Column alignment", "Table with more than 524,288 missing cells"]);
    for (const { feature, example, verdicts, result } of others.filter(row => !described.includes(row.feature))) {
      const plain = verdicts[0] === "no";
      const shown = (plain ? typed(result) : result.join("").replaceAll("&nbsp;", "").replaceAll(/\\([[\]*\\])/g, "$1")).replaceAll(/\s/g, "");
      assert.equal(shown, written(readWiki(markdownToWiki(example!).wiki), plain), `${feature} in v2`);
      if (verdicts[1] !== "same") assert.equal(shown, written(markdownToAdf(example!).adf, plain), `${feature} in v3`);
    }
  });

  it("what is easy to get wrong is not reported, and what to write in its place is right", () => {
    const [, section] = read("compatibility/markdown-to-jira.md").split("| You write | You get | Write this instead |\n");
    const rows = [...section.split("\n\n")[0].matchAll(/^\| `(.+?)` \| .+ \| `(.+?)` \|$/gm)];
    assert.equal(rows.length, 4);
    for (const [, wrong, right] of rows) for (const markdown of [wrong, right]) assert.deepEqual(markdownToWiki(markdown).warnings, [], markdown);
  });
});

/* The table of what gets lost on the way from Jira to Markdown. */

const n = (type: string, attrs: Record<string, unknown> = {}, ...content: AdfNode[]): AdfNode => ({ type, attrs, content });
const t = (text: string, ...marks: AdfMark[]): AdfNode => ({ type: "text", text, marks });
const p = (...content: AdfNode[]) => n("paragraph", {}, ...content);
const image = (...marks: AdfMark[]): AdfNode => ({ ...n("media", { type: "external", url: "https://e.com/a.png" }), marks });
/** A table with this cell below its header. */
const tableWith = (attrs: Record<string, unknown>, ...content: AdfNode[]) =>
  n("table", {}, n("tableRow", {}, n("tableHeader", {}, p(t("a")))), n("tableRow", {}, n("tableCell", attrs, ...content)));

/** Wiki markup or a node of ADF for each row. */
const LOSSES: Record<string, (string | AdfNode)[]> = {
  "Colour of a text, or behind it": ["{color:red}a{color}", p(t("a", { type: "backgroundColor", attrs: { color: "#fedec8" } }))],
  "Alignment or indentation of a paragraph": [
    { ...p(t("a")), marks: [{ type: "alignment", attrs: { align: "center" } }] }, { ...p(t("a")), marks: [{ type: "indentation", attrs: { level: 1 } }] },
  ],
  "Remark on a part of a text": [p(t("a", { type: "annotation", attrs: { id: "1", annotationType: "inlineComment" } }))],
  "Size, place and border of an image": [
    "!https://e.com/a.png|width=300!", n("mediaSingle", { layout: "wrap-left" }, image()), n("mediaSingle", {}, image({ type: "border", attrs: { size: 1, color: "#000000" } })),
  ],
  "Title of a link": [p(t("a", { type: "link", attrs: { href: "https://e.com/", title: "b" } }))],
  "Wrapped lines of a code block": [n("codeBlock", { wrap: true }, t("a"))],
  "Numbered list that starts at more than nine digits": [n("orderedList", { order: 1234567890 }, n("listItem", {}, p(t("a"))))],
  Panel: ["{panel}\na\n{panel}"],
  "Collapsed section": [n("expand", { title: "a" }, p(t("b")))],
  "Text in columns": [n("layoutSection", {}, n("layoutColumn", { width: 50 }, p(t("a"))), n("layoutColumn", { width: 50 }, p(t("b"))))],
  Decisions: [n("decisionList", {}, n("decisionItem", {}, t("a")))],
  "Task without a text": [n("taskList", {}, n("taskItem", { state: "TODO" }))],
  // The panel itself has a warning, too. test/back.test.ts has a task in one.
  "Task in a panel, and an open task with `[x]` in its text": [n("taskList", {}, n("taskItem", { state: "TODO" }, t("a [x]")))],
  "Mention of a person": ["[~jsmith]", p(n("mention", { id: "1", text: "@Ann" }))],
  Date: [p(n("date", { timestamp: "1766534400000" }))],
  Status: [p(n("status", { text: "Done", color: "green" }))],
  "Card for a link": [p(n("inlineCard", { url: "https://e.com/" })), n("blockCard", { url: "https://e.com/" }), n("embedCard", { url: "https://e.com/", layout: "center" })],
  "Caption of an image": [n("mediaSingle", {}, image(), n("caption", {}, t("a")))],
  "Icon in another colour": ["(*r) (off)"],
  "Icon that is no emoji": [p(n("emoji", { shortName: ":bufo:" }))],
  "Macro, and everything else": [n("extension", { extensionKey: "a", extensionType: "b", text: "c" })],
  "Table without a header": ["|a|b|"],
  "Ordinary cell in the first row, next to a header": ["||a|b|"],
  "Header in another row than the first": ["||a||\n||b||"],
  "Merged cells": [tableWith({ colspan: 2 }, p(t("a"))), tableWith({ rowspan: 2 }, p(t("a")))],
  "Width, colour and numbers in a table": [tableWith({ colwidth: [90], background: "#ffffff" }, p(t("a"))), { ...tableWith({}, p(t("a"))), attrs: { isNumberColumnEnabled: true } }],
  "List, code block, quote or heading in a cell": [
    "||a||\n|* b|", "||a||\n|# b|", "||a||\n|{code}b{code}|", tableWith({}, n("blockquote", {}, p(t("a")))), tableWith({}, n("heading", { level: 1 }, t("a"))),
  ],
  "Rule in a cell": [tableWith({}, n("rule"))],
  "Code in a cell with a backslash before a vertical bar": [tableWith({}, p(t("a\\|b", { type: "code" })))],
  "Thousands of blocks in each other": [Array.from({ length: 5_000 }).reduce<AdfNode>(one => n("bulletList", {}, n("listItem", {}, one)), p(t("a")))],
  "Attached file or image": ["[^a.log]", "!a.png!"],
  "Link without a full address": ["[a|/browse/KEY-1]", "[a|#b]"],
  "Address that is no link in Jira": [p(t("https://e.com/a a@b.cd"))],
};

/** What comes back without a warning: wiki markup, and what has to be in the Markdown. */
const WORKS: Record<string, [wiki: string, markdown: string]> = {
  "Paragraphs and line breaks": ["a\nb\n\nc", "a\\\nb\n\nc"],
  Headings: ["h2. a", "## a"],
  "Bold, italics, strikethrough": ["*a* _b_ -c-", "**a** *b* ~~c~~"],
  "Underline, subscript and superscript, as `<u>`, `<sub>` and `<sup>`": ["+a+ ~b~ ^c^", "<u>a</u> <sub>b</sub> <sup>c</sup>"],
  "Bulleted, numbered and nested lists": ["* a\n** b\n\nx\n\n# c", "- a\n  - b\n\nx\n\n1. c"],
  "Tasks, as `- [x]`": ["* ☑ a", "- [x] a"],
  Quotes: ["{quote}a{quote}", "> a"],
  "Tables with a header": ["||a||\n|b|", "| a |\n| - |\n| b |"],
  "Code in a line, and code blocks": ["{{a}}\n{code:sql}\nb\n{code}", "`a`\n\n```sql\nb\n```"],
  "Links with a full address": ["[a|https://e.com/]", "[a](https://e.com/)"],
  "Images on the web": ["!https://e.com/a.png!", "![](https://e.com/a.png)"],
  Rules: ["----", "---"],
  Emoji: ["(/) 😀", "✅ 😀"],
};

describe("the tables of losses", () => {
  const page = read("compatibility/jira-to-markdown.md");
  it("come after what works", () => {
    const [, list] = page.match(/\n## Works\n\n((?:- .+\n)+)/)!;
    assert.deepEqual([...list.matchAll(/^- (.+)$/gm)].map(([, one]) => one), Object.keys(WORKS));
    for (const [wiki, markdown] of Object.values(WORKS)) assert.deepEqual(wikiToMarkdown(wiki), { markdown, warnings: [] });
  });

  const rows = [...page.matchAll(/^\| (.{3,}?) \| ([≈✗]) \| .+ \|$/gm)];

  it("has every loss once", () => assert.deepEqual(rows.map(([, loss]) => loss).sort(), Object.keys(LOSSES).sort()));

  const kindOf = Object.fromEntries([...page.matchAll(/^\| (.) \| .+ \| `(\w+)` \|$/gm)].map(([, sign, kind]) => [sign, kind]));
  it("say what each sign is in the warnings", () => assert.deepEqual(kindOf, { "≈": "approximated", "✗": "unsupported" }));

  for (const [, loss, sign] of rows) {
    it(loss, () => {
      const warnings = LOSSES[loss].flatMap(one => {
        const { warnings } = typeof one === "string" ? wikiToMarkdown(one) : loss.startsWith("Thousands") ? adfToMarkdown({ type: "doc", version: 1, content: [one] }) : fromAdf([one]);
        assert.ok(warnings.length > 0, String(one));
        return warnings;
      });
      assert.deepEqual([...new Set(warnings.map(({ kind }) => kind))], [kindOf[sign]]);
    });
  }
});

it("the first page says what marklingo tells about its examples", () => {
  const rows = [...read("index.md").split("\n## ")[0].matchAll(/^\| `(.+?)` \| .+ \| (.+) \|$/gm)];
  assert.equal(rows.length, 4);
  for (const [, markdown, told] of rows) {
    for (const { warnings } of [markdownToWiki(markdown), markdownToAdf(markdown)]) {
      assert.deepEqual(warnings.map(({ reason }) => reason), told.startsWith("Nothing") ? [] : [told]);
    }
  }
});

const CMARK = existsSync(join(root, ".cache/cmark.node"));
it("the page on correctness has the number of inputs that `npm run verify` has", { skip: !CMARK && "It takes `npm run cmark`" }, async () => {
  const [{ CONVERTING }, { BACK }, { CIRCLE }] = await Promise.all([import("../verify/conversion.ts"), import("../verify/back.ts"), import("../verify/circle.ts")]);
  const thousands = (checks: Check[]) => `${Math.round(checks.filter(({ full }) => !full).reduce((sum, { domain }) => sum + domain().size, 0) / 1000)},000`;
  const fromWiki = BACK.filter(({ name }) => name.endsWith(" of wiki markup") || name.includes(" of wiki markup, "));
  const thereAndBack = BACK.filter(({ name }) => name.includes("there and back"));
  const fromAdf = BACK.filter(check => !fromWiki.includes(check) && !thereAndBack.includes(check));
  const page = read("correctness.md");
  const rows = [...page.matchAll(/^\| \[.+?\]\(#.+?\) \| \w+ \| .*?([\d,]+).*? \|/gm)].map(([, inputs]) => inputs);
  assert.deepEqual(rows, [CONVERTING, CONVERTING, fromWiki, fromAdf].map(thousands));
  assert.deepEqual([thereAndBack, CIRCLE].map(thousands), ["7,000", "7,000"]);
  for (const [, inputs] of page.matchAll(/([\d]+,000) (?:inputs|pieces|documents)/g)) assert.ok([...rows, "7,000"].includes(inputs), inputs);
});

it("the list of what the parser reads in another way than GitHub has what verify/gaps.ts has", () => {
  const [, list] = read("scope-and-limits.md").split("## Rare cases that read differently on GitHub");
  const rows = [...list.matchAll(/^\| (.+?) \| (.+?) \| (.+?) \|$/gm)].map(([, row]) => row).slice(2);
  assert.deepEqual(rows, GAPS.map(({ what }) => what));
});

const slug = (title: string) => title.toLowerCase().replace(/[^\w -]/g, "").replaceAll(" ", "-");

describe("pages", () => {
  const anchors = (text: string) => [...text.replace(BLOCK, "").matchAll(/^#+ (.+)$/gm)].map(([, title]) => slug(title));

  for (const page of ["index.md", ...ALL, FULL]) {
    it(`${page} links only to what is there`, () => {
      for (const [, to] of read(page).replace(BLOCK, "").replace(/`[^`\n]*`/g, "").matchAll(/\]\((?!https?:)([^)]+)\)/g)) {
        const [path, anchor] = to.split("#");
        // The website has what is in public/ at its root.
        const isAtRoot = page.startsWith("public/") || path.includes("llms");
        const file = path ? join(isAtRoot ? "" : dirname(page), path.replace(/^\/?(?=llms)/, "public/").replace(/(.+)\.html$/, (_, name) => fileOf(name))) : page;
        assert.ok(existsSync(join(docs, file)), to);
        if (anchor) assert.ok(anchors(read(file)).includes(anchor), to);
      }
    });
  }

  it("README.md links only to what is there", () => {
    for (const [, path, anchor] of read("../README.md").replace(BLOCK, "").matchAll(/\]\((?!https:)([^)#]+)(?:#([^)]+))?\)/g)) {
      assert.ok(existsSync(join(root, path)), path);
      if (anchor) assert.ok(anchors(readFileSync(join(root, path), "utf8")).includes(anchor), `${path}#${anchor}`);
    }
  });

  it("are all in the menu of the website, and it leads only to what is there", () => {
    // Only the first page has a name of its own there. The others have their title.
    const [first, ...rest] = JSON.parse(read("_meta.json"));
    const inMenu = rest.flatMap((item: string | { name: string }) =>
      typeof item === "string" ? [item] : JSON.parse(read(`${item.name}/_meta.json`)).map((name: string) => `${item.name}/${name}`));
    assert.deepEqual([first.name, inMenu.map(fileOf)], ["index", PAGES]);
    for (const [, page] of read("index.md").matchAll(/\]\(\.\/(.+?)\)/g)) assert.ok(PAGES.includes(page), page);
  });
});

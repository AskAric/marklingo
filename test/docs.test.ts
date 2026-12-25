// Checks docs/ against the library: every example is run. After a change to the output,
// UPDATE_DOCS=1 node --test test/docs.test.ts writes the new one.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { format } from "node:util";
import { toAdf } from "../src/adf/from-gfm.ts";
import { check } from "../src/adf/schema.ts";
import { convert } from "../src/converter/convert.ts";
import { ADF, WIKI } from "../src/converter/jira.ts";
import { APPROXIMATED } from "../src/converter/reasons.ts";
import { parseMarkdown } from "../src/gfm/parse.ts";
import { Source } from "../src/gfm/source.ts";
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToMarkdown } from "../src/index.ts";
import type { AdfDocument, AdfMark, AdfNode, Difference, Warning } from "../src/index.ts";
import { Checker } from "../src/validator/checker.ts";
import { ofAdf, ofMarkdown } from "../src/validator/meaning.ts";
import { toWiki } from "../src/wiki/from-adf.ts";
import type { Check } from "../verify/check.ts";
import { MARKDOWN } from "../verify/domains.ts";
import { GAPS } from "../verify/gaps.ts";
import { mutants } from "../verify/mutants.ts";
import { identical, notesOfAdf, notesOfMarkdown } from "../verify/second.ts";
import { readWiki } from "./jira.ts";

const root = fileURLToPath(new URL("..", import.meta.url));
const docs = join(root, "docs");
const read = (page: string) => readFileSync(join(docs, page), "utf8");
/** The pages after the first one, docs/index.md. */
const PAGES = ["getting-started.md", "correctness.md", "compatibility/index.md", "compatibility/markdown-to-jira.md", "compatibility/jira-to-markdown.md", "scope-and-limits.md"];
/** In the order in which llms-full.txt has them. */
const ALL = ["public/llms.txt", ...PAGES];
const FULL = "public/llms-full.txt";
/** Too long to be read in docs/: what the library makes of each feature, word for word. */
const EXAMPLES = "../test/examples.md";

const documentOf = (...content: AdfNode[]): AdfDocument => ({ type: "doc", version: 1, content });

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
  const { markdown, warnings } = language === "jira" ? wikiToMarkdown(source) : fromAdf(...JSON.parse(source));
  return `${reported(warnings)}\n\n${fenced("markdown", markdown)}`;
}

/** An example has to be something that Jira could have. */
function fromAdf(...content: AdfNode[]): { markdown: string; warnings: Warning[] } {
  const document = documentOf(...content);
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

/** No example may reach a network. This notes what one would send. */
const sent: { url: string; method?: string; body: unknown }[] = [];
globalThis.fetch = async (url, { method, body } = {}) => (sent.push({ url: String(url), method, body: JSON.parse(String(body)) }), new Response());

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

describe("examples", () => {
  const same = (page: string, right: string) => {
    if (process.env.UPDATE_DOCS) writeFileSync(join(docs, page), right);
    else assert.equal(existsSync(join(docs, page)) ? read(page) : "", right);
  };

  for (const page of ["index.md", ...ALL]) it(page, async () => same(page, withSignatures(await withPrinted(withOutputs(read(page)), page))));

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
    // A picture is only words there.
    .replaceAll(/^!\[(.+)\]\(\.\/images\/[^)]+\)$/gm, "$1")
    .replaceAll(/\]\((?:compatibility\/)?index\.(?:md|html)\)/g, "](#compatibility)")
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
  "Code block with a first line that is indented more than another line": ["```\n  a\nb\n```", "```\n  a\n    b\n c\n```"],
  "Underline, subscript, superscript": ["<u>a</u> H<sub>2</sub>O m<sup>2</sup>"],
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

/* What works in both directions. */

const SPAN = /(`+)( ?)(.+?)\2\1(?!`)/g;
/** What the lines of a cell say, without the signs that make them code. */
const typed = (lines: string[]) => lines.map(line => line.replaceAll(SPAN, "$3")).join("\n");
const linesOf = (cell: string) => cell.replaceAll("\\|", "|").split("<br />");
const alsoWorks = (page: string) => [...page.split("\n## Also works\n")[1].split("\n## ")[0].matchAll(/^- (.+)/gm)].map(([, one]) => one);

const [, LEGEND, BOTH] = read("compatibility/index.md").split("\n## ");
const SHARED = [...BOTH.matchAll(/^\| (\w.+?)<br \/>(.+) \| (.+) \| (.+) \|$/gm)].map(([, feature, markdown, wiki, names]) => ({ feature, markdown: typed(linesOf(markdown)), wiki: typed(linesOf(wiki)), names: linesOf(names).map(name => name.slice(1, -1)) }));
/** The names of all nodes and marks. */
const namesIn = (nodes: AdfNode[]): string[] => nodes.flatMap(({ type, marks = [], content = [] }) => [type, ...marks.map(mark => mark.type), ...namesIn(content)]);
const KINDS = Object.fromEntries([...LEGEND.matchAll(/^\| (.) \| .+ \| `(\w+)` \|$/gm)].map(([, sign, kind]) => [sign, kind]));

describe("what works in both directions", () => {
  it("comes with what each sign is in the warnings", () => assert.deepEqual(KINDS, { "≈": "approximated", "✗": "unsupported" }));
  it("has examples, and the whole ADF of one", () => {
    assert.equal(SHARED.length, 12);
    const [, markdown, json] = /The whole of `(.+)` is:\n\n`(.+)`/.exec(BOTH)!;
    assert.deepEqual(markdownToAdf(markdown).adf.content, [JSON.parse(json)]);
  });
  for (const { feature, markdown, wiki, names } of SHARED) {
    it(feature, () => {
      assert.deepEqual(markdownToWiki(markdown), { wiki, warnings: [] });
      const back = wikiToMarkdown(wiki);
      assert.deepEqual(back.warnings, []);
      assert.deepEqual(markdownToWiki(back.markdown), { wiki, warnings: [] });
      const { adf, warnings } = markdownToAdf(markdown);
      // These are everywhere, so only the first row has them.
      const isNew = (name: string) => names.includes(name) || !["text", "paragraph", "hardBreak"].includes(name);
      assert.deepEqual(new Set(namesIn(adf.content).filter(isNew)), new Set(names));
      const fromAdf = adfToMarkdown(adf);
      assert.deepEqual([...warnings, ...fromAdf.warnings], []);
      assert.deepEqual(markdownToAdf(fromAdf.markdown), { adf, warnings: [] });
    });
  }
});

describe("the features", () => {
  const verdict = ({ warnings }: { warnings: Difference[] }) => (warnings.some(({ kind }) => kind === "unsupported") ? "no" : warnings.length > 0 ? "close" : "same");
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
  const same = [...SHARED.map(({ feature }) => feature), ...alsoWorks(page).map(one => one.replace(/[:,].*/, ""))].map(feature => ({ feature, example: undefined, verdicts: ["same", "same"] }));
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

const n = (type: string, attrs: Record<string, unknown> = {}, ...content: AdfNode[]): AdfNode => ({ type, ...(Object.keys(attrs).length > 0 && { attrs }), ...(content.length > 0 && { content }) });
const t = (text: string, ...marks: AdfMark[]): AdfNode => ({ type: "text", text, marks });
const p = (...content: AdfNode[]) => n("paragraph", {}, ...content);
const image = (...marks: AdfMark[]): AdfNode => ({ ...n("media", { type: "external", url: "https://e.com/a.png" }), marks });
/** A table with this cell below its header. */
const tableWith = (attrs: Record<string, unknown>, ...content: AdfNode[]) =>
  n("table", {}, n("tableRow", {}, n("tableHeader", {}, p(t("a")))), n("tableRow", {}, n("tableCell", attrs, ...content)));

/** Wiki markup or a node of ADF for each row. */
const LOSSES: Record<string, (string | AdfNode)[]> = {
  "Size or colour of a text, or the colour behind it": ["{color:red}a{color}", { ...p(t("a")), marks: [{ type: "fontSize", attrs: { fontSize: "small" } }] }, p(t("a", { type: "backgroundColor", attrs: { color: "#fedec8" } }))],
  "Alignment or indentation of a paragraph": [
    { ...p(t("a")), marks: [{ type: "alignment", attrs: { align: "center" } }] }, { ...p(t("a")), marks: [{ type: "indentation", attrs: { level: 1 } }] },
  ],
  "Remark on a part of a text": [p(t("a", { type: "annotation", attrs: { id: "1", annotationType: "inlineComment" } }))],
  "Size, place and border of an image": [
    "!https://e.com/a.png|width=300!", n("mediaSingle", { layout: "wrap-left" }, image()), n("mediaSingle", {}, image({ type: "border", attrs: { size: 1, color: "#000000" } })),
  ],
  "Title of a link": [p(t("a", { type: "link", attrs: { href: "https://e.com/", title: "b" } }))],
  "Width or wrapped lines of a code block": [n("codeBlock", { wrap: true }, t("a")), { ...n("codeBlock", {}, t("a")), marks: [{ type: "breakout", attrs: { mode: "wide" } }] }],
  "Numbered list that starts at more than nine digits": [n("orderedList", { order: 1234567890 }, n("listItem", {}, p(t("a"))))],
  Panel: ["{panel}\na\n{panel}"],
  "Collapsed section": [n("expand", { title: "a" }, p(t("b")))],
  "Text in columns": [n("layoutSection", {}, n("layoutColumn", { width: 50 }, p(t("a"))), n("layoutColumn", { width: 50 }, p(t("b"))))],
  Decisions: [n("decisionList", { localId: "1" }, n("decisionItem", { localId: "2", state: "DECIDED" }, t("a")))],
  "Task without a text": [n("taskList", { localId: "1" }, n("taskItem", { localId: "2", state: "TODO" }))],
  // The panel itself has a warning, too. test/back.test.ts has a task in one.
  "Task in a panel, and an open task with `[x]` in its text": [n("taskList", { localId: "1" }, n("taskItem", { localId: "2", state: "TODO" }, t("a [x]")))],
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
  "Table with more than 32,768 empty cells, also from merged cells": ["||a".repeat(1000) + "||" + "\n|b|".repeat(100)],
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

/** What comes back without a warning, though Markdown to Jira has one: wiki markup or a node of ADF, and what has to be in the Markdown. */
const WORKS: Record<string, [jira: string | AdfNode, markdown: string]> = {
  "Task that is done | `- [x] Stop the job`": [n("taskList", { localId: "1" }, n("taskItem", { localId: "2", state: "DONE" }, t("Stop the job"))), "- [x] Stop the job"],
  "Icon of Jira, such as `(/)` | ✅": ["(/)", "✅"],
  "Image with a link on it, in v3 | `[![A chart](https://e.com/chart.png)](https://e.com/)`": [n("mediaSingle", {}, { type: "media", attrs: { type: "external", url: "https://e.com/chart.png", alt: "A chart" }, marks: [{ type: "link", attrs: { href: "https://e.com/" } }] }), "[![A chart](https://e.com/chart.png)](https://e.com/)"],
};

describe("the tables of losses", () => {
  const page = read("compatibility/jira-to-markdown.md");
  it("come after what works", () => {
    const [, section] = page.split("\n## Also works\n");
    assert.deepEqual([...section.split("\n## ")[0].matchAll(/^\| (.+ \| .+) \|$/gm)].map(([, row]) => row).slice(2), Object.keys(WORKS));
    for (const [jira, markdown] of Object.values(WORKS)) assert.deepEqual(typeof jira === "string" ? wikiToMarkdown(jira) : fromAdf(jira), { markdown, warnings: [] });
  });

  it("says what becomes of a link on an image in wiki markup", () => {
    const [, wiki, lines] = /^\| `(\[!.+)` \| (.+) \|$/m.exec(page)!;
    assert.deepEqual(wikiToMarkdown(wiki.replace("\\|", "|")), { markdown: linesOf(lines).map(line => typed([line])).join("\n\n"), warnings: [] });
  });

  const rows = [...page.matchAll(/^\| (.{3,}?) \| ([≈✗]) \| .+ \|$/gm)];

  it("has every loss once", () => assert.deepEqual(rows.map(([, loss]) => loss).sort(), Object.keys(LOSSES).sort()));

  for (const [, loss, sign] of rows) {
    it(loss, () => {
      const warnings = LOSSES[loss].flatMap(one => {
        const { warnings } = typeof one === "string" ? wikiToMarkdown(one) : loss.startsWith("Thousands") ? adfToMarkdown(documentOf(one)) : fromAdf(one);
        assert.ok(warnings.length > 0, String(one));
        return warnings;
      });
      assert.deepEqual([...new Set(warnings.map(({ kind }) => kind))], [KINDS[sign]]);
    });
  }
});

/** What the page has in quotes or says in words, and an example of it. */
const UNREPORTED: Record<string, (() => { warnings: Warning[] })[]> = {
  "Several spaces": [() => markdownToWiki("a   b  \n   c")],
  "A line break": [() => markdownToWiki("a<br>"), () => markdownToWiki("# a<br>")],
  "The number of line breaks": [() => markdownToWiki(table("![a](https://e.com/i)<br>b")), () => wikiToMarkdown("||a||\n|!https://e.com/i!\nb|")],
  "A paragraph, heading or quote": [() => markdownToWiki("#\n\n>\n\na"), () => fromAdf(p(), n("blockquote", {}, p()))],
  "An empty line in a list item": [() => markdownToWiki("- a\n\n  b"), () => markdownToWiki("-\n  - b")],
  "Empty lines between the items": [() => markdownToWiki("- a\n\n- b"), () => markdownToAdf("1. a\n\n2. b")],
  "The line under a space": [() => markdownToWiki("<u>a </u>b")],
  "Where an image stands": [() => markdownToAdf("![a](https://e.com/i)")],
  "Another kind of line end": [() => markdownToWiki("a\r\nb"), () => wikiToMarkdown("{code}\r\na\r\nb\r\n{code}")],
  "The number of a line break": [() => markdownToWiki("one&#10;two"), () => markdownToAdf("one&#10;two")],
  "Another name for the same language": [() => markdownToWiki("```sh\na\n```"), () => markdownToWiki("```shell\na\n```")],
  "Bold text in the first row": [() => markdownToWiki(table("a").replace("A", "**A**")), () => wikiToMarkdown("||*a*||\n|b|")],
  "Another spelling of the same address": [() => markdownToWiki("[a](https://e.com/\\\\b)")],
};

it("the page on limits lists what has no warning", () => {
  const list = [...read("scope-and-limits.md").split("## What is not reported")[1].split("\n## ")[0].matchAll(/^- (.+)/gm)].map(([, one]) => one);
  assert.deepEqual(list.map(one => Object.keys(UNREPORTED).find(start => one.startsWith(start))), Object.keys(UNREPORTED));
  for (const [what, examples] of Object.entries(UNREPORTED)) for (const example of examples) assert.deepEqual(example().warnings, [], what);
  assert.equal(wikiToMarkdown("||a||\n|!https://e.com/i!\nb|").markdown.split("\n")[2], "| ![](https://e.com/i)<br><br>b |");
  assert.equal(wikiToMarkdown("{noformat}\r\na\r\nb\r\n{noformat}").markdown, "```\na\nb\n```");
  assert.equal(markdownToWiki("[a](https://e.com/\\\\b)").wiki, "[a|https://e.com/%5Cb]");
});

it("the pages say where the limits are", () => {
  const [links, levels] = [
    (count: number) => markdownToWiki(`[${"\\|a".repeat(count)}](https://e.com/)`), (count: number) => markdownToWiki(Array.from({ length: count }, (_, i) => `${"  ".repeat(i)}- a`).join("\n")),
  ].map(at => (count: number) => at(count).warnings.some(({ kind }) => kind === "unsupported"));
  assert.deepEqual([links(50), links(51), levels(20), levels(21)], [false, true, false, true]);
  assert.ok(read("compatibility/markdown-to-jira.md").includes("more than 50 of these signs"));
  const [node] = JSON.parse(read("../package.json")).engines.node.match(/\d+/);
  for (const page of ["getting-started.md", "../README.md"]) assert.ok(read(page).includes(`You need Node ${node} or later.`), page);
});

it("what marklingo cannot see in v2 has no warning", () => {
  for (const wiki of ["[a|https://e.com/|tip]", "!https://e.com/i|align=right!", "{code:sql|linenumbers=true}\na\n{code}", "{anchor:a}b"]) assert.deepEqual(wikiToMarkdown(wiki).warnings, [], wiki);
  assert.equal(wikiToMarkdown("{code}\na\n{code}").markdown, "```java\na\n```");
});

it("the page to start with sends what Jira takes, and says why there are codes for letters", () => {
  const { wiki } = markdownToWiki("Restart **after** the backup.");
  assert.deepEqual(sent, [{ url: "https://jira.example.com/rest/api/2/issue/KEY-1/comment", method: "POST", body: { body: wiki } }]);
  const [, wrong, right] = /In `(.+?)`, GitHub would not show bold[^]+?In `(.+?)`, GitHub does/.exec(read("getting-started.md"))!;
  assert.ok(markdownToWiki(wrong).wiki.startsWith("\\*"));
  assert.deepEqual(wikiToMarkdown(markdownToWiki(right).wiki), { markdown: right, warnings: [] });
  assert.equal(markdownToWiki("<!-- a -->").wiki, "");
});

it("README.md says what marklingo tells about its examples", () => {
  const rows = [...read("../README.md").split("\n## ")[0].matchAll(/^\| `(.+?)` \| .+ \| (.+) \|$/gm)];
  assert.equal(rows.length, 3);
  for (const [, markdown, told] of rows) {
    for (const { warnings } of [markdownToWiki(markdown), markdownToAdf(markdown)]) {
      assert.deepEqual(warnings.map(({ reason }) => reason), told.startsWith("Nothing") ? [] : [told]);
    }
  }
});

it("the picture on the first page shows what Jira makes of the Markdown, without and with marklingo", () => {
  const markdown = "# Release 2.4\n\nRestart **after** the backup.\n\n| Step | Owner |\n| --- | --- |\n| Backup | Mia |\n| Restart | Tom |\n\nThen run `npm test`.";
  const { wiki, warnings } = markdownToWiki(markdown);
  assert.deepEqual(warnings, []);
  const [without, converted] = [markdown, wiki].map(text => readWiki(text).content!);
  assert.deepEqual([without, converted].map(nodes => nodes.map(({ type }) => type)), [["orderedList", "paragraph", "table", "paragraph"], ["heading", "paragraph", "table", "paragraph"]]);
  const textOf = (nodes: AdfNode[]): string => nodes.map(({ text, content = [] }) => text ?? textOf(content)).join("");
  // The comments are next to each other. Who wrote them, and the titles above them, are not from Jira.
  const drawn = [...read("images/before-after.svg").matchAll(/<text(?: class="([^"]+)")? x="(\d+)"[^>]*>(.+?)<\/text>/g)]
    .filter(([, looks = ""]) => !/label|name|quiet|initial/.test(looks))
    .map(([, , x, text]) => ({ isLeft: Number(x) < 380, text: text.replaceAll(/<[^>]+>/g, "") }));
  const inPicture = (left: boolean) => drawn.filter(({ isLeft }) => isLeft === left).map(({ text }) => text).join("").replaceAll(" ", "");
  assert.equal(inPicture(true), `1.${textOf(without)}`.replaceAll(" ", ""));
  assert.equal(inPicture(false), textOf(converted).replaceAll(" ", ""));
});

const CMARK = existsSync(join(root, ".cache/cmark.node"));
it("the page on correctness and CONTRIBUTING.md have the numbers that `npm run verify` has", { skip: !CMARK && "It takes `npm run cmark`" }, async () => {
  const [{ CONVERTING }, { BACK }, { CIRCLE }, { READING }] = await Promise.all([import("../verify/conversion.ts"), import("../verify/back.ts"), import("../verify/circle.ts"), import("../verify/reference.ts")]);
  const sizeOf = (checks: Check[]) => checks.filter(({ full }) => !full).reduce((sum, { domain }) => sum + domain().size, 0);
  const thousands = (checks: Check[]) => `${Math.round(sizeOf(checks) / 1000)},000`;
  const millions = (count: number) => `${Number((count / 1e6).toFixed(1))} million`;
  const fromWiki = BACK.filter(({ name }) => name.includes("wiki markup"));
  const fromAdf = BACK.filter(check => !fromWiki.includes(check) && !check.name.includes("there and back"));
  // What verify/sensitivity.ts breaks.
  const broken = [...readFileSync(join(root, "verify/sensitivity.ts"), "utf8").matchAll(/^    files: \[(.*)\]/gm)].flatMap(([, files]) => [...files.matchAll(/"(.+?)"/g)])
    .reduce((sum, [, file]) => sum + mutants(stripTypeScriptTypes(readFileSync(join(root, file), "utf8"))).length, 0);
  const page = read("correctness.md");
  const rows = [...page.matchAll(/^\| .+ \| .*?(\d+,000) \|$/gm)].map(([, inputs]) => inputs);
  const right = [CONVERTING, CONVERTING, fromWiki, fromAdf, CIRCLE].map(thousands);
  assert.deepEqual(rows, right);
  const every = [...READING, ...CONVERTING, ...BACK, ...CIRCLE];
  const all = every.reduce((sum, { domain }) => sum + domain().size, 0);
  const long = every.filter(({ name, full }) => full && name.includes("a lot of")).reduce((sum, { domain }) => sum + domain().size, 0);
  const [reading, usual, more, combinations] = [sizeOf(READING), sizeOf(every), long, Math.floor(MARKDOWN.length ** 4 / 1e6) * 1e6].map(millions);
  const changes = `${Math.floor(broken / 1000)},000`;
  for (const said of [
    `| cmark-gfm | ${reading} |`, `| ${usual} inputs |`, `Up to 3 of ${MARKDOWN.length} pieces of Markdown`, `${MARKDOWN.length} pieces make more than ${combinations} combinations`, `more than ${changes} ways`, `tries ${more} more long inputs`,
  ]) assert.ok(page.includes(said), said);
  // Wherever else the page has a number.
  assert.deepEqual([...page.matchAll(/[\d.]+ million|\d+,\d{3}/g)].map(([said]) => said).filter(said => ![...right, reading, usual, more, combinations, changes].includes(said)), []);
  assert.deepEqual([...new Set([...page.matchAll(/(\d+) rare cases/g)].map(([, count]) => Number(count)))], [GAPS.length]);
  assert.ok(CONVERTING.some(({ name, full }) => !full && name === `3 of ${MARKDOWN.length} pieces of Markdown`));
  for (const said of [`about ${usual}.`, `Tries ${more} more long inputs`, `about ${Math.round(all / 1e6)} million inputs`]) assert.ok(read("../CONTRIBUTING.md").includes(said), said);
});

it("the page on correctness shows what happens in each step", () => {
  const page = read("correctness.md");
  const [markdown, wiki, adf, library, listOfMarkdown, listOfWiki, refusal] = [...page.slice(page.indexOf("## Online verification")).matchAll(/^```text\n([^]*?)\n```$/gm)].map(([, text]) => text);
  const drafts = [WIKI, ADF].map(target => target.write(new Source(markdown, target).root, "break"));
  assert.deepEqual(drafts, [wiki, documentOf(JSON.parse(adf))]);

  // Step 1: the lists.
  // The library adds empty ids, which the page leaves out.
  assert.deepEqual(JSON.parse(JSON.stringify(readWiki(wiki)).replaceAll('"attrs":{"localId":null},', "")).content, [JSON.parse(library)]);
  for (const list of [ofMarkdown(new Source(markdown, WIKI).root, "break"), ofAdf([JSON.parse(adf)])]) assert.deepEqual([JSON.parse(listOfMarkdown)], list);
  assert.deepEqual([JSON.parse(listOfWiki)], WIKI.read(wiki));
  assert.throws(() => check(documentOf(JSON.parse(adf))), { message: refusal });

  // Steps 2 and 3: each part alone.
  const parts = [...page.matchAll(/^\| `(.+)` \| (Wrong|Right) \|$/gm)].map(([, part, verdict]) => [part, verdict]);
  for (const target of [WIKI, ADF]) {
    const holds = (part: string) => new Checker<unknown>(target, "break").holds(new Source(part, target).root);
    assert.ok(!holds(markdown));
    assert.deepEqual(parts, markdown.split("\n>\n").map(part => [part.slice(2), holds(part) ? "Right" : "Wrong"]));
  }

  // Step 4: the result.
  const [v2, v3] = [markdownToWiki(markdown), markdownToAdf(markdown)];
  assert.equal(v2.wiki.split("\n")[1], /^- \*\*v2:\*\* `(.+)`$/m.exec(page)![1]);
  assert.deepEqual(v3.adf.content[0].content![0], JSON.parse(/^- \*\*v3:\*\* `(.+)`$/m.exec(page)![1]));
  for (const { warnings } of [v2, v3]) {
    assert.equal(warnings.length, 1);
    assert.ok(page.replaceAll("\n", " ").includes(`"${warnings[0].reason}"`));
  }
  assert.ok([WIKI, ADF].every(target => target.tolerated.has("alignment")));
  assert.ok(["*", "[", "<br>", "\n"].every(piece => MARKDOWN.includes(piece)));
});

it("the page on correctness shows how the second comparison finds a mistake in the first one", () => {
  const [text, result] = [notesOfMarkdown(parseMarkdown("**wait**")), notesOfAdf(readWiki("wait").content!)];
  const lines = (notes: typeof text) => notes.map(({ char, looks }) => (char + " " + looks).trim()).join(", ");
  const page = read("correctness.md");
  assert.ok(page.includes(`| ${lines(text)} |`));
  assert.ok(page.includes(`the lines are "${lines(text)}", and for the result, the lines are "${lines(result)}"`));
  const picture = read("images/second-program.svg").replaceAll(/<style>[^]*<\/style>|<\/?tspan[^>]*>/g, "");
  const drawn = [...picture.matchAll(/<text x="(\d+)" y="\d+">([a-z](?: bold)?)<\/text>/g)];
  assert.deepEqual(["38", "168"].map(at => drawn.filter(([, x]) => x === at).map(([, , line]) => line).join(", ")), [lines(text), lines(result)]);
  // The first one is right today. Without bold in its list, it would not be.
  const [meant, shown] = [ofMarkdown(parseMarkdown("**wait**"), "break"), ofAdf(readWiki("wait").content!)];
  assert.notDeepEqual(meant, shown);
  assert.deepEqual(JSON.parse(JSON.stringify(meant).replace('["strong"]', "[]")), shown);
  assert.equal(identical(text, result), false);
});

it("the page on correctness shows what a broken converter does", () => {
  const change = (nodes: AdfNode[], broken: (node: AdfNode) => AdfNode[]): AdfNode[] =>
    nodes.flatMap(broken).map(node => (node.content ? { ...node, content: change(node.content, broken) } : node));
  const forgetsBold = (node: AdfNode) => [{ ...node, marks: node.marks?.filter(({ type }) => type !== "strong") }];
  const losesWait = (node: AdfNode) => (node.text === "wait" ? [] : [node]);
  const markdown = "Then **wait**.";
  const page = read("correctness.md").replaceAll("\n", " ");
  // The picture, and the words for those who cannot see it.
  const picture = read("images/converter-mistake.svg");
  const [typed, forgotten, shown, source] = ["typed", "first", "shown", "warned"].map(id => new RegExp(`id="${id}">(.+?)<`).exec(picture)![1]);
  assert.equal(typed, markdown);
  const words = /!\[(You typed .+?)\]\(\.\/images\/converter-mistake\.svg\)/.exec(page)![1].replaceAll("\\", "");
  for (const said of [`You typed "${typed}"`, `the first result is "${forgotten}"`, `What you get is "${shown}"`, `a warning that ${source} was`]) assert.ok(words.includes(said), said);
  const [, lost] = /loses the word "wait" and writes `(.+?)`/.exec(page)!;
  for (const [broken, sent] of [[forgetsBold, forgotten], [losesWait, lost]] as const) {
    const write = (root: Parameters<typeof toAdf>[0]) => change(toAdf(root, "break"), broken);
    const v2 = { ...WIKI, write: (root: Parameters<typeof toAdf>[0]) => toWiki(write(root)) };
    const v3 = { ...ADF, write: (root: Parameters<typeof toAdf>[0]) => documentOf(...write(root)) };
    const { root } = new Source(markdown, WIKI);
    assert.equal(v2.write(root), sent);
    assert.equal(v3.write(root).content[0].content!.map(({ text }) => text).join(""), sent);
    for (const { output, unsupported } of [convert(markdown, v2, "break"), convert(markdown, v3, "break")]
      .map(report => ({ output: "output" in report ? report.output : undefined, unsupported: report.unsupported }))) {
      const content = (typeof output === "string" ? readWiki(output) : output!).content!;
      assert.deepEqual(content.map(({ content = [] }) => content.map(({ text }) => text).join("")), [shown]);
      assert.deepEqual(unsupported.map(({ source }) => source), [source]);
    }
  }
});

it("the list of what the parser reads in another way than GitHub has what verify/gaps.ts has", () => {
  const [, list] = read("scope-and-limits.md").split("## Rare cases that read differently on GitHub");
  const rows = [...list.matchAll(/^\| (.+?) \| (.+?) \| (.+?) \|$/gm)].map(([, row]) => row.split("<br />")).slice(2);
  // An example has a piece of code for each line. The page shows what nobody would see, and has a backslash before each bar.
  const plain = (code: string) => code.replace(/^(`*) ?([^]*?) ?\1$/, "$2").replaceAll("\\|", "|").replaceAll("·", " ").replaceAll("⇥", "\t").replaceAll("<DEL>", "\u007f").replaceAll("<FF>", "\f");
  assert.deepEqual(rows.map(([what, ...lines]) => ({ what, example: lines.map(plain).join("\n") })), GAPS.map(({ what, example }) => ({ what, example })));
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
        const file = path ? join(isAtRoot ? "" : dirname(page), path.replace(/^\/?(?=llms)/, "public/").replace(/\.html$/, ".md")) : page;
        assert.ok(existsSync(join(docs, file)), to);
        if (anchor) assert.ok(anchors(read(file)).includes(anchor), to);
      }
    });
  }

  for (const file of ["README.md", "CONTRIBUTING.md"]) it(`${file} links only to what is there`, () => {
    for (const [, path, anchor] of read(`../${file}`).replace(BLOCK, "").matchAll(/\]\((?!https:)([^)#]+)(?:#([^)]+))?\)/g)) {
      assert.ok(existsSync(join(root, path)), path);
      if (anchor) assert.ok(anchors(readFileSync(join(root, path), "utf8")).includes(anchor), `${path}#${anchor}`);
    }
  });

  it("are all in the menu of the website, and it leads only to what is there", () => {
    // Only the first page has a name of its own there. The others have their title.
    const [first, ...rest] = JSON.parse(read("_meta.json"));
    // A folder leads to its first page.
    const inMenu = rest.flatMap((item: string | { name: string }) =>
      typeof item === "string" ? [item] : ["index", ...JSON.parse(read(`${item.name}/_meta.json`))].map((name: string) => `${item.name}/${name}`));
    assert.deepEqual([first.name, inMenu.map((name: string) => `${name}.md`)], ["index", PAGES]);
    for (const [, page] of read("index.md").matchAll(/\]\(\.\/(?!images\/)(.+?)\)/g)) assert.ok(PAGES.includes(page), page);
  });
});

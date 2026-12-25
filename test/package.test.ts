// The package as its users get it: built, packed, and unpacked where it finds only its own dependencies.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const repository = fileURLToPath(new URL("..", import.meta.url));
const installed = join(repository, "node_modules");
const tsc = join(installed, "typescript", "bin", "tsc");
const { exports, dependencies } = JSON.parse(readFileSync(join(repository, "package.json"), "utf8"));

// Started by `npm publish --dry-run`, npm would pass that on, and nothing would be packed here.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name)));

/**
 * What reads Markdown. The converter and the comparison both believe it, so nobody would notice in a call that a new version
 * reads something in another way. It is only right as `npm run verify` has compared it with cmark-gfm: with this version.
 */
const READERS = ["mdast-util-from-markdown", "mdast-util-gfm", "micromark-core-commonmark", "micromark-extension-gfm"];

/** Runs a program, and fails with everything it said. */
function run(program: string, args: string[], cwd: string): string {
  const { status, error, stdout, stderr } = spawnSync(program, args, { cwd, env, encoding: "utf8" });
  assert.equal(status, 0, `${program} ${args.join(" ")}\n${error ?? ""}\n${stdout}\n${stderr}`);
  return stdout;
}

const USE_JS = `
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToAdf, wikiToMarkdown } from "marklingo";
const { adf } = markdownToAdf("**a** b");
console.log(JSON.stringify([markdownToWiki("**a** b").wiki, adf, adfToMarkdown(adf).markdown, wikiToAdf("*a* b").adf, wikiToMarkdown("*a* b").markdown]));
`;

const USE_CJS = `
const { markdownToWiki } = require("marklingo");
console.log(markdownToWiki("**a** b").wiki);
`;

// Where a type is missing it is \`any\`, which would hide everything: then there is no error where one is expected.
const USE_TS = `
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToAdf, wikiToMarkdown } from "marklingo";
import type { AdfDocument, AdfMark, AdfNode, Difference, MarkdownOptions, Warning, WarningKind } from "marklingo";

const options: MarkdownOptions = { newline: "space" };
const { wiki, warnings }: { wiki: string; warnings: Difference[] } = markdownToWiki("a", options);
const { adf }: { adf: AdfDocument } = markdownToAdf(wiki);
const [first]: AdfNode[] = adf.content;
const marks: AdfMark[] | undefined = first?.marks;
const kinds: WarningKind[] = [...adfToMarkdown(adf).warnings, ...wikiToAdf(wiki).warnings].map((warning: Warning) => warning.kind);
export const text: string = wikiToMarkdown(wiki).markdown;
export const lines: number[] = warnings.map(({ line }) => line);
export { kinds, marks };

// @ts-expect-error
export const number: number = markdownToWiki("a").wiki;
// @ts-expect-error
markdownToAdf("a", { newline: "tab" });
// @ts-expect-error
export const kind: "nothing" = wikiToMarkdown("a").warnings[0]!.kind;
// @ts-expect-error
export const line: string = warnings[0]!.line;
`;

describe("the package", () => {
  let folder: string;
  let user: string;
  let unpacked: string;
  /** Every file in its dist/. */
  const built = () => readdirSync(join(unpacked, "dist"), { recursive: true, withFileTypes: true }).filter(entry => entry.isFile()).map(({ parentPath, name }) => join(parentPath, name));

  before(() => {
    folder = mkdtempSync(join(realpathSync(tmpdir()), "marklingo-"));
    const source = join(folder, "source");
    // Never into dist/ of the repository, which somebody may be using.
    run(process.execPath, [tsc, "-p", repository, "--outDir", join(source, "dist")], repository);
    for (const file of ["package.json", "README.md", "LICENSE"]) cpSync(join(repository, file), join(source, file));
    // Things that must stay at home.
    for (const file of [".env", "tsconfig.json", "src/index.ts", "test/a.test.ts", "test-online/a.ts", "verify/run.ts", "docs/index.md"]) {
      mkdirSync(dirname(join(source, file)), { recursive: true });
      writeFileSync(join(source, file), "");
    }
    run("npm", ["pack", "--ignore-scripts", "--offline", "--pack-destination", folder], source);
    const tarball = readdirSync(folder).find(name => name.endsWith(".tgz"))!;
    run("tar", ["-xzf", tarball], folder);

    user = join(folder, "user");
    unpacked = join(user, "node_modules", "marklingo");
    cpSync(join(folder, "package"), unpacked, { recursive: true });
    // Its dependencies are where only the package itself finds them, so that it cannot count on anything else.
    for (const name of Object.keys(dependencies)) {
      const link = join(unpacked, "node_modules", name);
      mkdirSync(dirname(link), { recursive: true });
      symlinkSync(join(installed, name), link, "junction");
    }
    writeFileSync(join(user, "package.json"), JSON.stringify({ type: "module" }));
    writeFileSync(join(user, "use.js"), USE_JS);
    writeFileSync(join(user, "use.cjs"), USE_CJS);
    writeFileSync(join(user, "use.ts"), USE_TS);
  });
  after(() => rmSync(folder, { recursive: true, force: true }));

  it("holds dist, LICENSE, README.md and package.json, and nothing else", () => {
    assert.deepEqual(readdirSync(join(folder, "package")).sort(), ["LICENSE", "README.md", "dist", "package.json"]);
    assert.deepEqual(built().filter(file => !/\.(js|d\.ts)$/.test(file)), []);
  });

  it("depends on what it imports, and on nothing else", () => {
    // A file in a package counts as the package.
    const imports = built().flatMap(file => Array.from(readFileSync(file, "utf8").matchAll(/ from "((?:@[^/"]+\/)?[^."/][^"/]*)[^"]*"/g), ([, name]) => name));
    // The types of mdast are all there is of it.
    assert.deepEqual([...new Set(imports)].map(name => (name === "mdast" ? "@types/mdast" : name)).sort(), Object.keys(dependencies).sort());
  });

  it("wants the versions it was tested with, or newer ones, but no newer ones of what reads Markdown", () => {
    const wanted = Object.keys(dependencies).map(name => {
      const { version } = JSON.parse(readFileSync(join(installed, name, "package.json"), "utf8"));
      return [name, READERS.includes(name) ? version : `^${version}`];
    });
    assert.deepEqual(dependencies, Object.fromEntries(wanted));
  });

  it("has every file its exports name", () => {
    const paths = Object.values<Record<string, string>>(exports).flatMap(conditions => Object.values(conditions));
    assert.ok(paths.length > 0);
    assert.deepEqual(paths.filter(path => !existsSync(join(unpacked, path))), []);
  });

  it("runs from plain JavaScript, where it may do nothing but read files", () => {
    const paragraph = [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "strong" }] }, { type: "text", text: " b" }] }];
    const adf = { type: "doc", version: 1, content: paragraph };
    assert.deepEqual(JSON.parse(run(process.execPath, ["--permission", "--allow-fs-read=*", "--disallow-code-generation-from-strings", "use.js"], user)), ["*a* b", adf, "**a** b", adf, "**a** b"]);
  });

  it("does not load prosemirror-view, as the docs say", () => {
    const load = `import Module, { registerHooks } from "node:module";
      const loaded = [];
      registerHooks({ load: (url, context, next) => (loaded.push(url), next(url, context)) });
      const { markdownToAdf, wikiToMarkdown } = await import("marklingo");
      console.log(JSON.stringify(markdownToAdf("- **a**\\n\\n![](http://e.com/i)").adf), wikiToMarkdown("{panel}a{panel}").markdown);
      const all = [...loaded, ...Object.keys(Module._cache)];
      console.log(["prosemirror-model", "prosemirror-view"].map(name => all.some(path => path.includes(\`/\${name}/\`))).join());`;
    writeFileSync(join(user, "loaded.js"), load);
    assert.match(run(process.execPath, ["loaded.js"], user), /\ntrue,false\n$/);
  });

  it("runs from CommonJS", () => assert.equal(run(process.execPath, ["use.cjs"], user), "*a* b\n"));

  for (const [module, moduleResolution] of [["nodenext", "nodenext"], ["preserve", "bundler"]]) {
    it(`has types for strict TypeScript, moduleResolution ${moduleResolution}`, () => {
      const compilerOptions = { module, moduleResolution, target: "es2023", lib: ["es2023"], strict: true, noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true, skipLibCheck: false, noEmit: true, types: [] };
      writeFileSync(join(user, "tsconfig.json"), JSON.stringify({ compilerOptions, files: ["use.ts"] }));
      run(process.execPath, [tsc, "-p", "."], user);
    });
  }
});

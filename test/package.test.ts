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
    writeFileSync(join(user, "use.ts"), USE_TS);
  });
  after(() => rmSync(folder, { recursive: true, force: true }));

  it("holds dist, LICENSE, README.md and package.json, and nothing else", () => {
    assert.deepEqual(readdirSync(join(folder, "package")).sort(), ["LICENSE", "README.md", "dist", "package.json"]);
    const built = readdirSync(join(folder, "package", "dist"), { recursive: true, withFileTypes: true }).filter(entry => entry.isFile());
    assert.deepEqual(built.map(({ name }) => name).filter(name => !/\.(js|d\.ts)$/.test(name)), []);
  });

  it("has every file its exports name", () => {
    const paths = Object.values<Record<string, string>>(exports).flatMap(conditions => Object.values(conditions));
    assert.ok(paths.length > 0);
    assert.deepEqual(paths.filter(path => !existsSync(join(unpacked, path))), []);
  });

  it("runs from plain JavaScript", () => {
    const paragraph = [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "strong" }] }, { type: "text", text: " b" }] }];
    const adf = { type: "doc", version: 1, content: paragraph };
    assert.deepEqual(JSON.parse(run(process.execPath, ["use.js"], user)), ["*a* b", adf, "**a** b", adf, "**a** b"]);
  });

  for (const [module, moduleResolution] of [["nodenext", "nodenext"], ["preserve", "bundler"]]) {
    it(`has types for strict TypeScript, moduleResolution ${moduleResolution}`, () => {
      const compilerOptions = { module, moduleResolution, target: "es2023", lib: ["es2023"], strict: true, noUncheckedIndexedAccess: true, exactOptionalPropertyTypes: true, skipLibCheck: false, noEmit: true, types: [] };
      writeFileSync(join(user, "tsconfig.json"), JSON.stringify({ compilerOptions, files: ["use.ts"] }));
      run(process.execPath, [tsc, "-p", "."], user);
    });
  }
});

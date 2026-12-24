// The steps of a conversion go the way docs/correctness.md tells, also with a mistake in marklingo.
import assert from "node:assert/strict";
import { it } from "node:test";
import type { Root } from "mdast";
import { toAdf } from "../src/adf/from-gfm.ts";
import { convertDocument } from "../src/converter/convert.ts";
import { WIKI } from "../src/converter/jira.ts";
import { plain } from "../src/converter/report.ts";
import { resolve } from "../src/gfm/resolve.ts";
import { Source } from "../src/gfm/source.ts";
import { wikiToAdf } from "../src/index.ts";
import type { AdfNode } from "../src/index.ts";
import { Checker } from "../src/validator/checker.ts";
import type { Target } from "../src/validator/checker.ts";
import { toWiki } from "../src/wiki/from-adf.ts";

/** `draft` is what is written first, and `sent` what comes out in the end. */
function run(markdown: string, target: Target<string> = WIKI, source = new Source(markdown, target)) {
  const draft = target.write(source.root, "break");
  const { output, warnings } = plain(convertDocument(source, new Checker(target, "break")));
  return { draft, sent: output, reasons: warnings.map(({ reason }) => reason) };
}

/** A mistake in what we write: bold text is forgotten. */
const withoutBold = (nodes: AdfNode[]): AdfNode[] =>
  nodes.map(node => ({ ...node, ...(node.marks && { marks: node.marks.filter(({ type }) => type !== "strong") }), ...(node.content && { content: withoutBold(node.content) }) }));
const FORGETFUL: Target<string> = { ...WIKI, write: (root, newline) => toWiki(withoutBold(toAdf(root, newline))) };

/** A mistake in what we read: the last block of the Markdown is skipped. */
function skipping(markdown: string): Source {
  const source = new Source(markdown, WIKI);
  const parsed: Root = { ...source.parsed, children: source.parsed.children.slice(0, -1) };
  return Object.assign(source, { parsed, original: resolve(parsed), root: resolve(parsed, { join: true }) });
}

it("Jira would show a heading in a quote as bold text in capitals, so it stays as it is", () => {
  const { draft, sent, reasons } = run("> # Later");
  assert.equal(draft, "{quote}\nh1. Later\n{quote}");
  assert.match(JSON.stringify(wikiToAdf(draft).adf), /"text":"LATER","marks":\[\{"type":"strong"/);
  assert.equal(sent, "{quote}\n\\# Later\n{quote}");
  assert.deepEqual(reasons, ["Jira cannot show this heading in a quote"]);
});

it("a mistake in what we write is noticed", () => {
  const { draft, sent, reasons } = run("Buy **apples**", FORGETFUL);
  assert.deepEqual([draft, sent, reasons.length], ["Buy apples", "Buy \\*\\*apples\\*\\*", 1]);
});

it("a mistake in what we read is noticed", () => {
  const markdown = "one two\n\nthree";
  const { draft, sent, reasons } = run(markdown, WIKI, skipping(markdown));
  assert.deepEqual([draft, reasons], ["one two", ["This library would lose some of this text"]]);
  assert.ok(sent.includes(markdown));
});

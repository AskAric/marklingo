// The way back is checked at every call. Here the writer makes mistakes on purpose, to see whether that is noticed.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AdfNode } from "../src/adf/adf.ts";
import { check } from "../src/adf/schema.ts";
import { convertBack } from "../src/converter/back.ts";
import { treeOf } from "../src/gfm/from-adf.ts";
import { markdownToAdf } from "../src/index.ts";
import { isReadAs, meansTheSame } from "../src/validator/back.ts";
import { DOCUMENTS } from "../verify/domains.ts";
import { edits } from "../verify/edits.ts";
import { identical, notesOfAdf } from "../verify/second.ts";

const document = (markdown: string) => markdownToAdf(markdown).adf;
const change = (nodes: AdfNode[], one: (node: AdfNode) => AdfNode): AdfNode[] => nodes.map(node => one({ ...node, ...(node.content && { content: change(node.content, one) }) }));
/** Writes another block than the one it is given. */
const mistaken = (one: (node: AdfNode) => AdfNode) => (node: AdfNode) => treeOf(change([node], one)[0]);

describe("a mistake in what we write", () => {
  it("is noticed if bold text is forgotten, and only that block is plain text", () => {
    const withoutBold = mistaken(node => ({ ...node, marks: node.marks?.filter(({ type }) => type !== "strong") }));
    assert.deepEqual(convertBack(document("# Done\n\nBuy **apples**\n\n- *now*"), withoutBold), {
      markdown: "# Done\n\nBuy apples\n\n- *now*",
      warnings: [{ kind: "unsupported", source: "Buy apples", reason: "This library would change this paragraph" }],
    });
  });

  it("is noticed if a word is lost, also next to something that is reported", () => {
    const withoutWord = mistaken(node => (node.text ? { ...node, text: node.text.replace("now", "") } : node));
    const adf = document("Restart now");
    adf.content[0].content!.push({ type: "mention", attrs: { id: "1", text: "@Ann" } });
    assert.deepEqual(convertBack(adf, withoutWord), { markdown: "Restart now\\@Ann", warnings: [{ kind: "unsupported", source: "Restart now@Ann", reason: "This library would change some of this text" }] });
  });

  it("is noticed if a sign is not escaped", () => {
    const tree = treeOf(document("1\\. a").content[0]).tree;
    assert.equal(isReadAs("1\\. a", { type: "root", children: tree }, document("1\\. a").content), true);
    assert.equal(isReadAs("1. a", { type: "root", children: tree }, document("1\\. a").content), false);
  });
});

/** Attributes that ADF does not have there, and the look of a line break or of a cell without text. In code, a line ending is a space. */
const NOTHING_TO_SEE = /^(?!heading\.level|orderedList\.order|codeBlock\.language|media\.(url|alt))\w+\.\w+ (added|made)| on hardBreak$|^tableCell made tableHeader$|^"\\n" added in text$/;

describe("a block that is changed in any single place", () => {
  /** Whether there is nothing to see that differs. This is said by other code than the library's. */
  const looksTheSame = (one: AdfNode[], other: AdfNode[]) => {
    try {
      return identical(notesOfAdf(one, true), notesOfAdf(other, true));
    } catch {
      return false;
    }
  };

  /** Whether Jira can have such a block at all. */
  const isValid = (content: AdfNode[]) => {
    try {
      check({ type: "doc", version: 1, content });
      return true;
    } catch {
      return false;
    }
  };

  it("does not pass for the Markdown of the one before", () => {
    let count = 0;
    const missed = new Map<string, string>();
    for (const markdown of DOCUMENTS) {
      for (const block of document(markdown).content) {
        const { tree, warnings } = treeOf(block);
        if (warnings.length > 0) continue;
        assert.ok(meansTheSame(block, tree, []), markdown);
        for (const { name, document: changed } of edits([block])) {
          count++;
          const one = changed as AdfNode[];
          // The writer reports what it does not know, and what it reports is not compared.
          if (one.length !== 1 || !meansTheSame(one[0], tree, []) || treeOf(one[0]).warnings.length > 0) continue;
          if (!looksTheSame(one, [block]) && !NOTHING_TO_SEE.test(name) && isValid(one) && !missed.has(name)) missed.set(name, JSON.stringify(one));
        }
      }
    }
    assert.deepEqual([...missed], []);
    assert.ok(count > 10_000, `Only ${count} were tried`);
  });
});

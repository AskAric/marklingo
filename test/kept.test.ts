// The comparison starts from the tree of the parser, so it cannot see what the parser has skipped.
// Here a part is taken out of the tree, as a mistake in the parser would do.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Nodes, Root } from "mdast";
import { convertDocument } from "../src/converter/convert.ts";
import { ADF, WIKI } from "../src/converter/jira.ts";
import { plain } from "../src/converter/report.ts";
import { resolve } from "../src/gfm/resolve.ts";
import { Source } from "../src/gfm/source.ts";
import { everything } from "../src/gfm/tree.ts";
import { Checker } from "../src/validator/checker.ts";
import type { Target } from "../src/validator/checker.ts";
import { keepsAll } from "../src/validator/kept.ts";
import { ofAdf } from "../src/validator/meaning.ts";

/** The tree without one of its nodes. */
const without = (node: Nodes, gone: Nodes): Nodes =>
  "children" in node ? ({ ...node, children: node.children.filter(child => child !== gone).map(child => without(child, gone)) } as Nodes) : node;

/** What is read if the parser skips `gone`. */
function skipping(source: Source, gone: Nodes): Source {
  const parsed = without(source.parsed, gone) as Root;
  return Object.assign(new Source(source.markdown, WIKI), { parsed, original: resolve(parsed), root: resolve(parsed, { join: true }) });
}

const DOCUMENT = `# one

two **three** \`four\` [five](https://e.com/hidden "hidden") ![six](https://e.com/hidden.png) &amp; 七，八 😀 <!-- hidden -->

3. nine
   - [x] ten

> eleven

\`\`\`js
twelve
\`\`\`

| a13 | b14 |
| --- | --- |
| c15 | d16 | hidden |

[fifteen][hidden]

[hidden]: https://e.com/hidden`;

/** What GFM shows of it. No word is there twice. */
const WORDS = ["one", "two", "three", "four", "five", "six", "七，八", "😀", "nine", "ten", "eleven", "twelve", "a13", "b14", "c15", "d16", "fifteen"];

const LOST = "This library would lose some of this text";

const TARGETS: Record<string, Target<any>> = { WIKI, ADF };

/** What is sent to Jira, as text, and what is reported. */
function convertTo(target: Target<any>, read: Source) {
  const { output, warnings } = plain(convertDocument(read, new Checker(target, "break")));
  return { sent: JSON.stringify(output), warnings };
}

describe("text that the parser skips", () => {
  const source = new Source(DOCUMENT, WIKI);
  const lostIn = (sent: string) => WORDS.filter(word => !sent.includes(word));
  for (const [name, target] of Object.entries(TARGETS)) {
    it(`is all there if nothing is skipped: ${name}`, () => {
      const { sent, warnings } = convertTo(target, source);
      assert.deepEqual(lostIn(sent), []);
      assert.ok(warnings.every(({ reason }) => reason !== LOST));
    });

    it(`is still there, and reported, whatever is skipped: ${name}`, () => {
      let whole = 0;
      for (const gone of everything(source.parsed)) {
        // Nobody was to see a comment or a definition, and `resolve` cannot do without the definition.
        if (gone.type === "root" || gone.type === "html" || gone.type === "definition") continue;
        const { sent, warnings } = convertTo(target, skipping(source, gone));
        assert.deepEqual(lostIn(sent), [], `without ${gone.type} in line ${source.lineOf(gone)}`);
        if (warnings.some(({ reason }) => reason === LOST)) {
          assert.deepEqual(warnings[0], { kind: "unsupported", line: 1, source: DOCUMENT, reason: LOST });
          whole++;
        }
      }
      assert.ok(whole > 25, `only ${whole} were noticed`);
    });
  }
});

describe("what GFM shows nobody is not missed", () => {
  // Mostly it has an x where that is so.
  for (const markdown of [
    "a &xi; b", "a &#120; b", "a &#x78; b", "a &#xAF; b", "a &frac12; b", "a&NotExists;",
    '[a](https://e.com/x "x") b', "[a **b**](https://e.com/x)", "[](https://e.com/x) b", "> [a\n> ](https://e.com/x) b", "- [\n  ](https://e.com/x)b", "[a][x]\n\n[x]: https://e.com/ 'x'", "[x]: https://e.com/x",
    "![a](https://e.com/x 'x') b", "![a][x]\n\n[x]: https://e.com/x.png", "![](https://e.com/x.png)b", "![a [b](https://e.com/x) c](https://e.com/x)",
    "```tex x\na\n```", "~~~tex\na\n~~~", "> - ```tex\n>   a\n>   ```", "- [x] a", "12. [x] a\n13. [ ] b", "1) [X] a", "* [x] a", "+  [x] a", "12. a",
    "| a |\n| - |\n| b | x | x |\n| c | x |", "a <!-- x --> b", "a <!-- x > x < x --> b", "<!-- x <x -->\n\na", "<!-- x --> <!-- x -->\n\na", "a <samp>b</samp> c", "a<br>b",
  ]) {
    for (const [name, target] of Object.entries(TARGETS)) {
      it(`${name}: ${JSON.stringify(markdown)}`, () => assert.ok(convertTo(target, new Source(markdown, target)).warnings.every(({ reason }) => reason !== LOST)));
    }
  }
});

describe("text", () => {
  const paragraphs = (...texts: string[]) => ofAdf(texts.map(text => ({ type: "paragraph", content: [{ type: "text", text }] })));
  const keeps = (markdown: string, ...shown: string[]) => keepsAll(new Source(markdown, WIKI), paragraphs(...shown));

  it("is wanted in its order, and as often as it was written", () => {
    assert.ok(keeps("a1\n\nb2\n\na1", "a1", "b2", "a1"));
    for (const shown of [["a1", "b2"], ["b2", "a1", "a1"], ["a1", "a1", "b2"], ["a1", "b", "a1"]]) assert.ok(!keeps("a1\n\nb2\n\na1", ...shown), shown.join());
  });

  // What stands in front shows, and a part of it is missing on the right.
  for (const [markdown, shown] of [
    ["a & b; c", "a & ; c"], ["a #12; b", "a #; b"], ["a &b c", "a & c"], ["a 3. b", "a . b"], ["3. a 4", "a"], ["- a 3", "a"], ["    a ```js b", "a ```"], ["[x]: https://e.com/\n\na", ""], ["[a](https://e.com/) b", "a"], ["- [y] a", "[] a"], ["- a [x]", "a []"], ["[a] (b)", "[a] ()"], ["\\[a](b)", "[a]()"], ["a < b > c", "a <> c"],
    ["`<b>`", "<>"], ["a ```js b", "a ``` b"], ["```js\na\nb\n```", "a"], ["[a b](https://e.com/)", "a"], ["![a b](https://e.com/)", "a"], ["| a |\n| - |\n| b |", "a"], ["<b>a</b>", ""], ["中，文。", "中文。"], ["😀😁", "😀"], ["é", "e"], ["Z", "z"], ["z", ""], ["Aa09", "Aa0"],
  ]) {
    it(`is missed in ${JSON.stringify(shown)}: ${JSON.stringify(markdown)}`, () => assert.ok(!keeps(markdown, shown)));
  }

  it("may lose ASCII signs and spaces, which may be Markdown", () => assert.ok(keeps("a !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~\u200b\u00a0b", "ab")));
});

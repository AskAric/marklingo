import assert from "node:assert/strict";
import { it } from "node:test";
import * as fc from "fast-check";
import { markdownToAdf, markdownToWiki } from "../src/index.ts";
import { checkAdf, unsupportedIn, seenInAdf, seenInJira, seenInMarkdown, textOf, withoutLooksOfSymbols } from "./jira.ts";

const PARTS = [
  "**", "*", "_", "~~", "`", "``", "|", "\\", "\\\\", "中", "文", "。", "，", "a", "b", "x1", " ", " ", "\n", "\n", "\n\n", "- ", "1. ", "2. ",
  "   ", "> ", "# ", "## ", "h1. ", "bq. ", "{", "}", "[", "](https://e.com/a)", "[t](https://e.com/)", "(", ")", ":D", ":)", ":", "!", "?", "??",
  "-", "--", "----", "+", "^", "~", "&lt;", "<br>", "\n\n| a | b |\n| - | - |\n| ", "\n```\n", "{code}", "{noformat}", "{quote}",
  "https://e.com/x", ".", ",", "/", "C:\\tmp", "@", "\"", ";", "😀", "é", "%", "#", "=", "<id>",
  "<b>", "</b>", "<sup>", "</sup>", "<u>", "</u>", "![i](https://e.com/i)",
];

/** Every character of `text`, in order, is somewhere in `shown`, which may have it as its Markdown. */
function contains(shown: string, text: string) {
  [shown, text] = [shown, text].map(part => part.replaceAll("&lt;", "<").replace(/<image [^>]*>/g, ""));
  const wanted = [...text];
  let found = 0;
  for (const char of shown) if (char === wanted[found]) found++;
  return found === wanted.length;
}

const markdowns = fc.array(fc.constantFrom(...PARTS), { minLength: 1, maxLength: 14 }).map(parts => parts.join(""));

it("is valid ADF that means the same, or says what it cannot show and keeps the text", async () => {
  await fc.assert(
    fc.property(markdowns, markdown => {
      const { adf, warnings } = markdownToAdf(markdown);
      checkAdf(adf);
      const shown = seenInAdf(adf);
      const meant = seenInMarkdown(markdown, { asJira: false });
      if (unsupportedIn({ warnings }).length === 0) assert.deepEqual(shown, meant);
      else assert.ok(contains(textOf(shown), textOf(meant).replaceAll("―", "")), JSON.stringify(adf));
    }),
    { seed: 20261223, numRuns: 20_000 },
  );
});

// Fixed seed: a failure here is a change in this code, not luck. Raise numRuns to search for more.
it("means the same to Jira, or says what it cannot show and keeps the text", async () => {
  await fc.assert(
    fc.property(markdowns, markdown => {
      const { wiki, warnings } = markdownToWiki(markdown);
      const shown = seenInJira(wiki);
      const meant = seenInMarkdown(markdown);
      if (warnings.length === 0) assert.deepEqual(shown, meant);
      else if (unsupportedIn({ warnings }).length === 0) assert.deepEqual(withoutLooksOfSymbols(shown), withoutLooksOfSymbols(meant));
      else assert.ok(contains(textOf(shown), textOf(meant).replaceAll("―", "")), wiki);
    }),
    { seed: 20261223, numRuns: 20_000 },
  );
});

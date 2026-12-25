// An empty report is a promise. These are the ways to break it by mistake, and none of them compiles:
// `npm run typecheck` fails where one of the lines after "@ts-expect-error" has no error.
import assert from "node:assert/strict";
import { it } from "node:test";
import { convert } from "../src/converter/convert.ts";
import { WIKI } from "../src/converter/jira.ts";
import { plain, Proof } from "../src/converter/report.ts";
import type { Found, Report } from "../src/converter/report.ts";
import { Source, Text } from "../src/gfm/source.ts";
import { rootOf } from "../src/gfm/tree.ts";
import { Checker } from "../src/validator/checker.ts";
import type { Target } from "../src/validator/checker.ts";
import { ofAdf } from "../src/validator/meaning.ts";
import { readWiki } from "../src/wiki/read.ts";

/** Never called. */
export function doesNotCompile(output: string, found: Found[], exact: Proof<string, "exact">, close: Proof<string, "close">, checker: Checker<string>) {
  const reports: Report<string>[] = [
    // @ts-expect-error Nothing says that the output was compared.
    { output, unsupported: [], approximated: [] },
    // @ts-expect-error The list may be empty.
    { output, unsupported: found, approximated: [] },
    // @ts-expect-error It is only close, so there is something to say.
    { proof: close, unsupported: [], approximated: [] },
    // @ts-expect-error The same, because this list may be empty too.
    { proof: close, unsupported: [], approximated: found },
    // @ts-expect-error An object that looks like a proof is none.
    { proof: { level: "exact" }, unsupported: [], approximated: [] },
    { proof: exact, unsupported: [], approximated: [] },
  ];
  // @ts-expect-error Only the comparison makes one.
  const made = new Proof("exact", { output, meant: [], shown: [] });
  // @ts-expect-error And nothing can be one and do it in another way.
  class Other extends Proof<string, "exact"> {}
  // @ts-expect-error A close one is no exact one, also with a cast.
  const cast = close as Proof<string, "exact">;
  // @ts-expect-error A tree that may have been repaired is not what somebody wrote.
  const repaired = Proof.of(rootOf([]), checker);
  // @ts-expect-error Neither is a text that was not read.
  const unread = Proof.of(new Text(""), checker);
  return [reports, made, Other, cast, repaired, unread];
}

it("refuses a proof that only a cast has made", () => {
  // The compiler takes a cast from something with less in it. There is no output behind it.
  const forged = { level: "exact" } as Proof<string, "exact">;
  assert.throws(() => plain({ proof: forged, unsupported: [], approximated: [] }), TypeError);
  assert.throws(() => plain({ proof: Object.create(Proof.prototype), unsupported: [], approximated: [] }), TypeError);
});

it("proves only what Jira shows as it was written", () => {
  const level = (markdown: string) => Proof.of(new Source(markdown, WIKI), new Checker(WIKI, "break"))?.level;
  assert.equal(level("**a** `b`"), "exact");
  assert.equal(level("**`a`**"), "close");
  assert.equal(level("1. a\n\n```\nb\n```\n\n2. c"), "close");
  assert.equal(level("![a](b.png)"), undefined);
});

/** Jira, but with a mistake of its own. */
const broken = (read: (wiki: string) => string): Target<string> => ({ ...WIKI, read: wiki => ofAdf(readWiki(read(wiki))) });

it("leaves one block as Markdown if two are only wrong next to each other", () => {
  const target = broken(wiki => wiki.replace("b\n\nc", "b\n\nx"));
  assert.deepEqual(plain(convert("a\n\nb\n\nc\n\nd", target, "break")), {
    output: "a\n\nb\n\n{noformat}\nc\n{noformat}\n\nd",
    warnings: [{ kind: "unsupported", line: 5, source: "c", reason: "Jira cannot show this paragraph" }],
  });
});

it("reports everything if nothing helps", () => {
  const { output, warnings } = plain(convert("a\n\nb", broken(() => "x"), "break"));
  assert.match(output, /a[^]*b/);
  assert.deepEqual(warnings[0], { kind: "unsupported", line: 1, source: "a\n\nb", reason: "Jira cannot show this text" });
});

it("leaves only the wrong blocks as Markdown, however many there are", () => {
  const target = broken(wiki => wiki.replaceAll("b\n\nc", "b\n\nx"));
  const { output, warnings } = plain(convert("**a**\n\nb\n\nc\n\n".repeat(30), target, "break"));
  assert.equal(output, "*a*\n\nb\n\n{noformat}\nc\n{noformat}\n\n".repeat(30).trim());
  assert.equal(warnings.length, 30);
});

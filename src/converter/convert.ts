// The way of a conversion. The whole document is written, read back and compared. If Jira shows
// what the Markdown means, that is all. If not, the parts that go wrong are left as their Markdown.
import type { Root } from "mdast";
import { Source, Text } from "../gfm/source.ts";
import type { Newline } from "../gfm/source.ts";
import { rootOf } from "../gfm/tree.ts";
import { Checker } from "../validator/checker.ts";
import type { Reading, Target } from "../validator/checker.ts";
import { keepsAll } from "../validator/kept.ts";
import { approximatedIn, inAnotherWay, joinedIn } from "./approximated.ts";
import { onItsOwn } from "./culprits.ts";
import { whyLeft } from "./reasons.ts";
import { asCode, repair } from "./repair.ts";
import type { Left } from "./repair.ts";
import { Proof } from "./report.ts";
import type { Found, Report, Some } from "./report.ts";

export function convert<Output>(markdown: string, target: Target<Output>, newline: Newline): Report<Output> {
  expectInput(markdown, newline);
  const checker = new Checker(target, newline);
  try {
    return convertDocument(new Source(markdown, target), checker);
  } catch (error) {
    // Thousands of quotes in each other are more than the stack can hold.
    if (!(error instanceof RangeError)) throw error;
    const text = new Text(markdown);
    return leaveWhole(text, checker, [{ line: 1, source: text.markdown, reason: "Jira cannot show blocks nested this deep" }]);
  }
}

/** For callers without types. Anything else would fail somewhere inside, or be taken for something it is not. */
function expectInput(markdown: unknown, newline: unknown) {
  if (typeof markdown !== "string") throw new TypeError(`The Markdown has to be a string, not ${markdown === null ? "null" : typeof markdown}`);
  if (newline !== "break" && newline !== "space") throw new TypeError(`"newline" has to be "break" or "space", not "${String(newline)}"`);
}

export function convertDocument<Output>(source: Source, checker: Checker<Output>): Report<Output> {
  const proof = Proof.of(source, checker);
  if (proof?.level === "exact") return { proof, unsupported: [], approximated: [] };
  if (proof?.level === "close") {
    const [first = whole(source, inAnotherWay(source.root)), ...others] = approximatedOf(source, checker, source.root, Proof.reading(proof));
    return { proof, unsupported: [], approximated: [first, ...others] };
  }
  const { root, reading, left } = repair(source, checker);
  const nothing = whole(source, whyLeft(source.root, []));
  const found = inOrder(left.map(one => cannotShow(source, checker, one)), ({ line, source }) => [line, source]);
  if (!reading) return leaveWhole(source, checker, [nothing, ...found]);
  // Only a mistake in this library can do this. The text itself is still right.
  if (!keepsAll(source, reading.shown)) return leaveWhole(source, checker, [whole(source, "This library would lose some of this text")]);
  const [first = nothing, ...others] = found;
  return { output: reading.output, unsupported: [first, ...others], approximated: approximatedOf(source, checker, root, reading) };
}

/** Shows all of the Markdown as it is. */
function leaveWhole<Output>(text: Text, checker: Checker<Output>, unsupported: Some): Report<Output> {
  const root = rootOf(asCode(text.markdown, checker));
  const reading = checker.read(root);
  if (!reading) return { output: checker.target.write(root, checker.newline), unsupported, approximated: [] };
  return { output: reading.output, unsupported, approximated: inOrder(approximatedIn(text, checker, root, reading)) };
}

const approximatedOf = <Output>(source: Source, checker: Checker<Output>, root: Root, reading: Reading<Output>) =>
  inOrder([...joinedIn(source, root), ...approximatedIn(source, checker, root, reading)]);

const whole = (text: Text, reason: string): Found => ({ line: 1, source: text.markdown, reason });

/** The place is only to blame if there is a better one. */
const cannotShow = <Output>(text: Text, checker: Checker<Output>, { node, why }: Left): Found =>
  ({ line: text.lineOf(node), source: text.of(node), reason: whyLeft(why.node, checker.holds(onItsOwn(why.node)) ? why.inside : []) });

/** In the order of the text, and only the first one of those that say the same. */
function inOrder(all: Found[], says = ({ line, source, reason }: Found): unknown[] => [line, source, reason]): Found[] {
  const once = new Map<string, Found>();
  for (const one of all) {
    const key = JSON.stringify(says(one));
    if (!once.has(key)) once.set(key, one);
  }
  return [...once.values()].sort((a, b) => a.line - b.line);
}

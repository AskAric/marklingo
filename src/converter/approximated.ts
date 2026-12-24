// Names what Jira shows only in the closest form there is, and the smallest part of the Markdown it is about.
import type { Nodes, Root } from "mdast";
import type { Source, Text } from "../gfm/source.ts";
import { isExact } from "../validator/checker.ts";
import type { Checker, Reading } from "../validator/checker.ts";
import { same } from "../validator/meaning.ts";
import type { Tolerance } from "../validator/meaning.ts";
import { alone, differing } from "./culprits.ts";
import { APPROXIMATED, describe } from "./reasons.ts";
import type { Found } from "./report.ts";

/** The differences in `root`, whose `whole` reading is close, but may not be exact. */
export function approximatedIn<Output>(text: Text, checker: Checker<Output>, root: Root, whole: Reading<Output>): Found[] {
  if (isExact(whole)) return [];
  const out: Found[] = [];
  const add = (node: Nodes, reason: string) => void out.push({ line: text.lineOf(node), source: text.of(node), reason });
  const known = new Set<Tolerance>();
  for (const block of root.children) {
    const reading = checker.rightly(alone(block));
    if (!reading || isExact(reading)) continue;
    const found = differing(block, checker.differences(alone(block)), checker.differences);
    // What the parser has put together itself has no place in the Markdown, but something around it has.
    for (const { node, inside, difference } of found) add([node, ...inside].find(one => one.position) ?? block, APPROXIMATED[difference]);
    for (const { difference } of found) known.add(difference);
    // Whatever has no name yet must not be kept quiet.
    if (!same(reading.meant, reading.shown, new Set(found.map(({ difference }) => difference)))) add(block, inAnotherWay(block));
  }
  if (!same(whole.meant, whole.shown, known)) add(root, inAnotherWay(root));
  return out;
}

/** The numbered lists that are one in Jira, and more than one in the Markdown. */
export const joinedIn = (source: Source, root: Root): Found[] =>
  source.joined(root).map(list => ({ line: source.lineOf(list), source: source.of(list), reason: APPROXIMATED.joinedList }));

export const inAnotherWay = (node: Nodes) => `Jira shows ${describe(node, [])} in another way`;

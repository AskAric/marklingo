import { transformer } from "../wiki/read.ts";
import { isCode, isSafe } from "./adf.ts";
import type { AdfDocument, AdfNode } from "./adf.ts";

/**
 * Throws unless Atlassian's editor accepts the document, and every address in it is safe. The editor
 * alone refuses code in a link, which the format itself allows, so there the code is looked at without it.
 */
export function check(document: AdfDocument): void {
  try {
    // The schema is private only in the types. It is the one the parser builds its documents with.
    transformer()["schema"].nodeFromJSON({ ...document, content: document.content.map(prepare) }).check();
  } catch (error) {
    // The editor calls what it refuses a RangeError too, which is kept for a full stack here.
    if (!(error instanceof RangeError) || /call stack/i.test(error.message)) throw error;
    throw new Error(error.message);
  }
}

function prepare(node: AdfNode): AdfNode {
  const { url, data } = node.attrs ?? {};
  const address = addressesIn([{ url, data }, ...(node.marks ?? []).map(({ attrs }) => attrs)]).find(address => !isSafe(address));
  if (address !== undefined) throw new Error(`Unsafe address: ${address}`);
  if (node.content) return { ...node, content: node.content.map(prepare) };
  if (!isCode(node)) return node;
  return { ...node, marks: node.marks?.filter(mark => mark.type !== "link") };
}

/** Every `url` and `href` in a value. The data of a card can be any JSON, so an address can be anywhere in it, also in a list. */
function addressesIn(value: unknown, isAddress = false): string[] {
  if (typeof value === "string") return isAddress ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(one => addressesIn(one, isAddress));
  return Object.entries(value ?? {}).flatMap(([name, one]) => addressesIn(one, name === "url" || name === "href"));
}

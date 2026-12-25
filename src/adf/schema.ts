import { createSpec, validateAttrs, validator } from "@atlaskit/adf-utils/dist/cjs/validator/validator.js";
import { transformer } from "../wiki/read.ts";
import { isCode, isSafe } from "./adf.ts";
import type { AdfDocument, AdfNode } from "./adf.ts";

const validate = validator();
type Attributes = Parameters<typeof validateAttrs>[0];
/** The types say nothing of a list: a card has either an address or data, for example. */
const specs = createSpec() as Record<string, { props?: { attrs?: Attributes | Attributes[] } } | undefined>;

/**
 * Throws unless Atlassian's editor and validator both accept the document, and every address in it is safe. Only the editor refuses
 * a document without blocks, and only the validator a value that an attribute cannot have. Neither looks at addresses in the data
 * of a card. The editor alone refuses code in a link, which the format itself allows, so there the code is looked at without it.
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
  // Without a callback, it throws.
  validate(document);
}

/** Whether a node or mark can have these attributes, or none. */
export const accepts = (type: string, attrs?: Record<string, unknown>) => [specs[type]?.props?.attrs].flat().some(spec => !spec || validateAttrs(spec, attrs));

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

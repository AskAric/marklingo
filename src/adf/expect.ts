import type { AdfDocument } from "./adf.ts";

/** For callers without types. Anything else would fail somewhere inside, or never end. This takes no stack, so it works for blocks of any depth. */
export function expectDocument(adf: unknown): asserts adf is AdfDocument {
  if (!isNode(adf) || adf.type !== "doc") throw new TypeError('The ADF has to be a document such as {"type":"doc","version":1,"content":[]}');
  const open: unknown[] = [adf];
  /** The nodes around the next one. Each of them stays in `open` until everything in it was looked at. */
  const around = new Set<unknown>();
  while (open.length > 0) {
    const node = open.at(-1);
    if (around.delete(node)) {
      open.pop();
      continue;
    }
    if (!isNode(node)) throw new TypeError(`This is no node of ADF: ${String(JSON.stringify(node)).slice(0, 100)}`);
    around.add(node);
    for (const child of node.content ?? []) {
      if (around.has(child)) throw new TypeError(`The ADF has a node of the type "${node.type}" that is around itself`);
      open.push(child);
    }
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);

// What is null counts as not there. Some programs write every field that they know.
const isMark = (value: unknown): value is Record<string, unknown> => isObject(value) && typeof value.type === "string" && isObject(value.attrs ?? {});

const isNode = (value: unknown): value is { type: string; content?: unknown[] | null } =>
  isMark(value) && Array.isArray(value.content ?? []) && Array.isArray(value.marks ?? []) && ((value.marks ?? []) as unknown[]).every(isMark) &&
  typeof (value.text ?? (value.type === "text" ? undefined : "")) === "string";

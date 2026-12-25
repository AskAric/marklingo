// Draws Markdown as GitHub does. It is read by the parser of the library, and only the HTML that GitHub allows is left in it.
import { raw } from "hast-util-raw";
import { defaultSchema, sanitize } from "hast-util-sanitize";
import { toJsxRuntime } from "hast-util-to-jsx-runtime";
import type { ElementContent } from "hast";
import type { Text } from "mdast";
import { toHast } from "mdast-util-to-hast";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
import { parseMarkdown } from "../../src/gfm/parse.ts";
import { checkDepth, Image, Link } from "./parts.tsx";

/** A single newline is a line break, as in a comment on GitHub. The library reads it like that, too. */
function text(_: unknown, { value }: Text): ElementContent[] {
  return value.split("\n").flatMap((line, i): ElementContent[] => [
    ...(i > 0 ? [{ type: "element" as const, tagName: "br", properties: {}, children: [] }] : []),
    { type: "text", value: line },
  ]);
}

export function OnGitHub({ markdown }: { markdown: string }) {
  const html = sanitize(raw(toHast(parseMarkdown(markdown), { allowDangerousHtml: true, handlers: { text } })), defaultSchema);
  checkDepth([html]);
  return toJsxRuntime(html, { Fragment, jsx, jsxs, components: { a: Link, img: Image } });
}

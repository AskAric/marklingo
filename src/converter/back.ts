// The way back, from Jira to Markdown. What is written is read again and compared, as on the way there. A block that
// goes wrong comes as its text alone. Only a mistake in this library can do that, but then it is not silent.
import type { Root } from "mdast";
import type { AdfDocument, AdfNode } from "../adf/adf.ts";
import { plainTree, textsOf, treeOf } from "../gfm/from-adf.ts";
import type { Written } from "../gfm/from-adf.ts";
import type { Warning } from "../gfm/warnings.ts";
import { writeMarkdown } from "../gfm/write.ts";
import { isReadAs, meansTheSame } from "../validator/back.ts";

/** How a block becomes Markdown. A test puts one with a mistake in its place. */
type Write = (node: AdfNode) => Written;

export function convertBack({ content }: AdfDocument, write: Write = treeOf): { markdown: string; warnings: Warning[] } {
  try {
    const blocks = content.map((node): Written => {
      const block = write(node);
      return meansTheSame(node, block.tree, block.warnings) ? block : onlyText([node], `This library would change this ${node.type}`);
    });
    const root: Root = { type: "root", children: blocks.flatMap(({ tree }) => tree) };
    const markdown = writeMarkdown(root);
    if (isReadAs(markdown, root, content)) return { markdown, warnings: blocks.flatMap(({ warnings }) => warnings) };
    return asText(content, "This library would change some of this text");
  } catch (error) {
    // Thousands of lists in each other are more than the stack can hold.
    if (!(error instanceof RangeError)) throw error;
    return asText(content, "Markdown cannot show blocks nested this deep");
  }
}

const onlyText = (nodes: AdfNode[], reason: string): Written => ({ tree: plainTree(nodes), warnings: [{ kind: "unsupported", source: textsOf(nodes).join("\n"), reason }] });

function asText(nodes: AdfNode[], reason: string): { markdown: string; warnings: Warning[] } {
  const { tree, warnings } = onlyText(nodes, reason);
  return { markdown: writeMarkdown({ type: "root", children: tree }), warnings };
}

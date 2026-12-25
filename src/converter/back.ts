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
  content ??= [];
  try {
    content = tidy(content);
    const wrong = (node: AdfNode) => onlyText([node], `This library would change this ${node.type}`);
    const blocks = content.map((node): Written => {
      const block = write(node);
      return meansTheSame(node, block.tree, block.warnings) ? block : wrong(node);
    });
    return joined(blocks, content)
      // Each on its own, to find out which one it is.
      ?? joined(blocks.map((block, i) => (joined([block], [content[i]]) ? block : wrong(content[i]))), content)
      ?? joined([onlyText(content, "This library would change some of this text")]);
  } catch (error) {
    // Thousands of lists in each other are more than the stack can hold.
    if (!(error instanceof RangeError)) throw error;
    return joined([onlyText(content, "Markdown cannot show blocks nested this deep")]);
  }
}

/** The Markdown of all blocks. With their `source`, only if it is read as they were meant. */
function joined(blocks: Written[]): { markdown: string; warnings: Warning[] };
function joined(blocks: Written[], source: AdfNode[]): { markdown: string; warnings: Warning[] } | undefined;
function joined(blocks: Written[], source?: AdfNode[]) {
  const root: Root = { type: "root", children: blocks.flatMap(({ tree }) => tree) };
  const markdown = writeMarkdown(root);
  return !source || isReadAs(markdown, root, source) ? { markdown, warnings: blocks.flatMap(({ warnings }) => warnings) } : undefined;
}

/** Without what is null or only for programs, and with one kind of line end, as Markdown has it. In an address, each is another one. */
const tidy = (nodes: AdfNode[]): AdfNode[] => JSON.parse(JSON.stringify(nodes), (key, value) => {
  if (value === null || key.startsWith("__")) return undefined;
  return typeof value === "string" && key !== "href" && key !== "url" ? value.replaceAll(/\r\n?/g, "\n") : value;
});

const onlyText = (nodes: AdfNode[], reason: string): Written => ({ tree: plainTree(nodes), warnings: [{ kind: "unsupported", source: textsOf(nodes).join("\n"), reason }] });

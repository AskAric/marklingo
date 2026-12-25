// What to say of a part that comes out in another way. Both directions say it with the same two kinds.

/**
 * `approximated`: it is there in the closest form there is. `unsupported`: there is nothing like it. On the way to Jira it
 * stands there as the Markdown it is, and on the way back only its text or its name is left.
 */
export type WarningKind = "unsupported" | "approximated";

/** Something that is not the same in the result. */
export type Warning = {
  kind: WarningKind;
  /** The part it is about. On the way back this is its text, the name of a file, or an address. */
  source: string;
  reason: string;
};

/** Tells of a loss by its name in this file, or of anything else by its name in ADF. */
export type Warn = (name: string, source: string, kind?: WarningKind) => void;

/** What Markdown cannot show, though all that it says is there. */
const APPROXIMATED: Record<string, string> = {
  // Looks
  textColor: "the colour of a text", backgroundColor: "the colour behind a text", annotation: "a remark on a text", fontSize: "the size of a text",
  alignment: "the alignment of a paragraph", indentation: "the indentation of a paragraph", "codeBlock wrap": "the wrapped lines of a code block",
  "media width": "the size of an image", "media height": "the size of an image", "mediaSingle width": "the size of an image", "mediaSingle layout": "the place of an image", border: "the border of an image",
  "orderedList order": "a list that starts at so high a number",
  // Blocks
  panel: "a panel", expand: "a collapsed section", nestedExpand: "a collapsed section", layoutSection: "columns of text", layoutColumn: "columns of text", decisionList: "decisions", caption: "a caption",
  taskItem: "a checkbox at this place", emptyTask: "a checkbox without a text",
  // Lines
  mention: "a mention", date: "a date", status: "a status", placeholder: "a placeholder", inlineCard: "a card", blockCard: "a card", embedCard: "a card", iconColor: "the colour of this icon",
  // Tables
  noHeader: "a table without a header", cellInHeader: "an ordinary cell in the first row", headerInBody: "a header outside of the first row",
  "tableCell colspan": "merged cells", "tableCell rowspan": "merged cells", "tableHeader colspan": "merged cells", "tableHeader rowspan": "merged cells",
  "tableCell colwidth": "the width of a column", "tableHeader colwidth": "the width of a column", "tableCell background": "the colour of a cell", "tableHeader background": "the colour of a cell",
  "table isNumberColumnEnabled": "the numbers of the rows", "table width": "the width of a table", "table layout": "the width of a table", "table displayMode": "the width of a table", breakout: "the width of a block",
  "bulletList in a cell": "a list in a table", "orderedList in a cell": "a list in a table", "codeBlock in a cell": "a code block in a table", "blockquote in a cell": "a quote in a table",
  "heading in a cell": "a heading in a table", "table in a cell": "a table in a table", codeInCell: "\\| in code in a table",
};
/** What Markdown cannot show, and only the text or name of it is left, or nothing. */
const UNSUPPORTED: Record<string, string> = {
  attachment: "an attached file", link: "a link without a full address", emoji: "this icon", extension: "a macro", inlineExtension: "a macro", bodiedExtension: "a macro", largeTable: "a table with this many empty cells",
  "rule in a cell": "a rule in a table",
};
/** Where Markdown is not to blame. */
const OTHERS: Record<string, string> = {
  address: "Markdown makes a link of this address",
  "link title": "This library leaves out the title of a link or image",
};

export function warningOf(name: string, source: string, kind: WarningKind = "approximated"): Warning {
  if (Object.hasOwn(OTHERS, name)) return { kind: "approximated", source, reason: OTHERS[name] };
  if (Object.hasOwn(UNSUPPORTED, name)) return { kind: "unsupported", source, reason: `Markdown cannot show ${UNSUPPORTED[name]}` };
  if (Object.hasOwn(APPROXIMATED, name)) return { kind: "approximated", source, reason: `Markdown cannot show ${APPROXIMATED[name]}` };
  return { kind, source, reason: `Markdown cannot show "${name}"` };
}

/** Whether it is about an address that is only text in Jira. */
export const isMadeLink = ({ reason }: Warning) => reason === OTHERS.address;

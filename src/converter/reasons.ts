// What to say in a report.
import type { Nodes } from "mdast";
import type { Tolerance } from "../validator/meaning.ts";

/** What to call every kind of node. */
const NAMES: Record<Nodes["type"], string> = {
  blockquote: "a quote", break: "a line break", code: "this code block", delete: "strikethrough", emphasis: "italics", footnoteDefinition: "a footnote", footnoteReference: "a footnote",
  heading: "this heading", html: "HTML", image: "an image", imageReference: "an image", inlineCode: "this code", link: "this link", linkReference: "this link", list: "this list",
  listItem: "this list item", paragraph: "this paragraph", root: "this text", strong: "bold text", table: "a table", tableCell: "this table cell", tableRow: "this table row",
  text: "this text", thematicBreak: "a rule", yaml: "front matter", definition: "this address",
  underline: "underlined text", subscript: "subscript", superscript: "superscript",
};
const PLACES: Partial<Record<Nodes["type"], string>> = {
  blockquote: "in a quote", listItem: "in a list", tableCell: "in a table", heading: "in a heading", strong: "in bold", emphasis: "in italics", delete: "struck through", link: "in a link",
  underline: "underlined", subscript: "in subscript", superscript: "in superscript",
};

/** Names a node by where it stands. `inside` is what it is in, from the inside out. */
export function describe(node: Nodes, inside: Nodes[]): string {
  if (node.type === "list" && node.ordered && (node.start ?? 1) !== 1) return `a numbered list that starts at ${node.start}`;
  // Code can stand in all the others, if need be without its formatting.
  const around = node.type === "inlineCode" ? inside.filter(({ type }) => type === "subscript" || type === "superscript") : inside;
  const place = around.map(parent => PLACES[parent.type]).find(Boolean);
  return place ? `${NAMES[node.type]} ${place}` : NAMES[node.type];
}

/** Why a node is left as its Markdown. ADF could have a task, so there Jira is not to blame. */
export const whyLeft = (node: Nodes, inside: Nodes[]): string =>
  node.type === "listItem" && node.checked != null ? "This library does not convert task lists" : `Jira cannot show ${describe(node, inside)}`;

/** What is not quite the same. Where Jira could do more, and only this library does not, it does not say that Jira cannot. */
export const APPROXIMATED: Record<Tolerance | "joinedList", string> = {
  alignment: "This library does not align the columns of a table",
  imageLine: "Jira shows an image on a line of its own",
  description: "Jira cannot hold every sign in the description of an image",
  title: "This library leaves out the title of a link or image",
  language: "Jira does not show this code in its language",
  codeEdges: "Jira does not show the empty lines around this code, or the indentation all of its lines share",
  codeFormat: "Jira shows code without other formatting",
  codeInLink: "This code in a link is shown as text",
  codeSymbols: "Jira shows \\ or | in this code as text",
  symbols: "Jira shows some signs in this text without their formatting",
  linkSymbols: "Jira leaves the signs [ ] | out of this link",
  address: "Jira makes a link of this address",
  joinedList: "Jira shows these numbered lists as one",
};

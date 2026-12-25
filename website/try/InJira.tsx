// Draws ADF as Jira does. Wiki markup comes here as ADF, too, made by the parser of Atlassian.
import { Fragment } from "react";
import type { CSSProperties, ReactNode } from "react";
import { TEXT_COLOR } from "../../src/adf/adf.ts";
import type { AdfMark, AdfNode } from "../../src/adf/adf.ts";
import { ICONS } from "../../src/adf/icons.ts";
import { checkDepth, Image, Link } from "./parts.tsx";

type Attrs = Record<string, unknown> | undefined;
/** Somebody may paste anything, so an attribute can be of any type. */
const string = (attrs: Attrs, name: string) => (typeof attrs?.[name] === "string" || typeof attrs?.[name] === "number" ? String(attrs[name]) : undefined);
const number = (attrs: Attrs, name: string) => (typeof attrs?.[name] === "number" ? attrs[name] : undefined);

const PANELS: Record<string, string> = { info: "ℹ️", note: "📝", tip: "💡", success: "✅", warning: "⚠️", error: "⛔" };

export function InJira({ content }: { content: AdfNode[] }) {
  checkDepth(content);
  return drawAll(content);
}

function drawAll(nodes: AdfNode[]): ReactNode {
  return nodes.map((node, i) => <Fragment key={i}>{drawNode(node)}</Fragment>);
}

function drawNode(node: AdfNode): ReactNode {
  const drawn = draw(node);
  return Array.isArray(node.marks) ? node.marks.reduceRight(withMark, drawn) : drawn;
}

function draw({ type, attrs, content, text }: AdfNode): ReactNode {
  const inside = Array.isArray(content) ? drawAll(content) : null;
  switch (type) {
    case "text":
      return String(text ?? "");
    case "hardBreak":
      return <br />;
    case "paragraph":
      // An empty one still takes a line in Jira.
      return <p>{content?.length ? inside : <br />}</p>;
    case "heading": {
      const Heading = `h${Math.min(Math.max(number(attrs, "level") ?? 1, 1), 6)}` as "h1";
      return <Heading>{inside}</Heading>;
    }
    case "bulletList":
      return <ul>{inside}</ul>;
    case "orderedList":
      return <ol start={number(attrs, "order")}>{inside}</ol>;
    case "listItem":
      return <li>{inside}</li>;
    case "blockquote":
      return <blockquote>{inside}</blockquote>;
    case "codeBlock":
      return <pre><code>{inside}</code></pre>;
    case "rule":
      return <hr />;
    case "table":
      return <div className="mk-table"><table><tbody>{inside}</tbody></table></div>;
    case "tableRow":
      return <tr>{inside}</tr>;
    case "tableHeader":
    case "tableCell": {
      const Cell = type === "tableHeader" ? "th" : "td";
      return <Cell colSpan={number(attrs, "colspan")} rowSpan={number(attrs, "rowspan")} style={{ backgroundColor: string(attrs, "background") }}>{inside}</Cell>;
    }
    case "panel": {
      const kind = string(attrs, "panelType") ?? "info";
      return (
        <div className={`mk-panel mk-panel-${kind}`} style={{ backgroundColor: string(attrs, "panelColor") }}>
          <span>{string(attrs, "panelIconText") ?? PANELS[kind]}</span>
          <div>{inside}</div>
        </div>
      );
    }
    case "expand":
    case "nestedExpand":
      return <details><summary>{string(attrs, "title") || "Click here to expand…"}</summary>{inside}</details>;
    case "layoutSection":
      return <div className="mk-columns">{inside}</div>;
    case "layoutColumn":
      return <div style={{ flex: number(attrs, "width") ?? 1 }}>{inside}</div>;
    case "taskList":
    case "decisionList":
      return <div className="mk-tasks">{inside}</div>;
    case "taskItem":
      return <div className="mk-task"><input type="checkbox" checked={attrs?.state === "DONE"} disabled readOnly /><div>{inside}</div></div>;
    case "decisionItem":
      return <div className="mk-task mk-decision"><span>⤷</span><div>{inside}</div></div>;
    case "mediaSingle":
      return <figure className={`mk-${string(attrs, "layout") ?? "center"}`}>{inside}</figure>;
    case "caption":
      return <figcaption>{inside}</figcaption>;
    case "media":
    case "mediaInline": {
      // 200 by 183 is what Atlassian's parser says of an image without a size.
      const width = attrs?.width === 200 && attrs.height === 183 ? undefined : number(attrs, "width");
      return <Image src={string(attrs, "url")} alt={string(attrs, "alt") ?? string(attrs, "id")} width={width} />;
    }
    case "mention":
      return <span className="mk-mention">{`@${(string(attrs, "text") ?? string(attrs, "id") ?? "").replace(/^@/, "")}`}</span>;
    case "emoji": {
      const name = string(attrs, "shortName") ?? "";
      return ICONS[name] ?? string(attrs, "text") ?? name;
    }
    case "date": {
      const date = new Date(Number(attrs?.timestamp));
      return <span className="mk-date">{Number.isNaN(date.getTime()) ? "Date" : date.toLocaleDateString("en", { dateStyle: "medium", timeZone: "UTC" })}</span>;
    }
    case "status":
      return <span className={`mk-status mk-status-${string(attrs, "color")}`}>{string(attrs, "text")}</span>;
    case "inlineCard":
    case "blockCard":
    case "embedCard":
      return <Link href={string(attrs, "url")}>{string(attrs, "url")}</Link>;
    default:
      // A macro, or something that is new in Jira.
      return inside ?? <span className="mk-file">{string(attrs, "text") ?? string(attrs, "extensionKey") ?? type}</span>;
  }
}

function withMark(inside: ReactNode, { type, attrs }: AdfMark): ReactNode {
  const styled = (style: CSSProperties) => <span style={style}>{inside}</span>;
  switch (type) {
    case "strong":
      return <strong>{inside}</strong>;
    case "em":
      return <em>{inside}</em>;
    case "strike":
      return <s>{inside}</s>;
    case "underline":
      return <u>{inside}</u>;
    case "code":
      return <code>{inside}</code>;
    case "subsup":
      return attrs?.type === "sup" ? <sup>{inside}</sup> : <sub>{inside}</sub>;
    case "link":
      return <Link href={string(attrs, "href")}>{inside}</Link>;
    case "textColor":
      // The color of ordinary text is another one on a dark page.
      return attrs?.color === TEXT_COLOR ? inside : styled({ color: string(attrs, "color") });
    case "backgroundColor":
      return styled({ backgroundColor: string(attrs, "color") });
    case "alignment":
      return <div style={{ textAlign: attrs?.align === "center" ? "center" : "right" }}>{inside}</div>;
    case "indentation":
      return <div style={{ marginInlineStart: `${1.9 * (number(attrs, "level") ?? 1)}rem` }}>{inside}</div>;
    default:
      return inside;
  }
}

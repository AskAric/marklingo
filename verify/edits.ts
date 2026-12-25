// Every way to change a document in one place. A comparison that overlooks one of them is broken.

type Json = { type: string; [key: string]: unknown };
export type Edit = { name: string; document: Json[] };

const ADF_TYPES = [
  "paragraph", "heading", "codeBlock", "blockquote", "bulletList", "orderedList", "listItem", "table", "tableRow", "tableCell", "tableHeader", "rule", "text", "hardBreak",
  "panel", "expand", "taskList", "decisionList", "mediaSingle", "media", "mediaInline", "mention", "emoji", "status", "date", "inlineCard", "extension", "layoutSection", "placeholder",
];
const MARKDOWN_TYPES = [
  "blockquote", "break", "code", "definition", "delete", "emphasis", "footnoteDefinition", "footnoteReference", "heading", "html", "image", "imageReference", "inlineCode",
  "link", "linkReference", "list", "listItem", "paragraph", "strong", "table", "tableCell", "tableRow", "text", "thematicBreak", "yaml",
  "underline", "subscript", "superscript",
];
const MARKS: Json[] = [
  { type: "strong" }, { type: "em" }, { type: "strike" }, { type: "code" }, { type: "underline" }, { type: "textColor", attrs: { color: "#ff0000" } }, { type: "textColor", attrs: { color: "#172b4d" } }, { type: "subsup", attrs: { type: "sup" } }, { type: "subsup", attrs: { type: "sub" } },
  { type: "link", attrs: { href: "https://other.com/" } }, { type: "annotation", attrs: { id: "1" } }, { type: "fragment" },
];

export const TAGS = ["<b>", "<B>", "</b>", "<b/>", "<br>", "<BR>", "<br/>", "<br />", "<br\n>", "<br><br>", "<br> <br/>\n", "x<br>", "<br>x", "<br x>", "<host>", "<Host>", "</host>", "<host/>", "<host />", " <host> ", "<h-1_2>", "<1h>", "<host a>", "x<host>", "<host>x", "<Table>", "<!-- x -->", "<!-- x -> y -->", "<!-- x -->x<!-- x -->", "<!-- x --><!- x -->", "<!---->\n<!-- <b> - -->", "<!-- x -->x", "x<!-- x -->", "<!-- x", "<!-->", "<!--->", "<!--> x -->", "<!---> x -->", "<!-- x --!>", "<!-- x --!> y -->", "<!-- x --><br>", "", "x"];

/** Tags that mean something together with others. */
const PAIRS = ["b", "strong", "i", "em", "s", "del", "strike", "u", "ins", "sub", "sup", "code", "kbd", "samp", "tt", "constructor"].flatMap(name => [`<${name}>`, `</${name.toUpperCase()} >`]);

/** The address, and others that differ from it in one character. */
const hrefs = (href: string) => [
  href, `${href}/`, `${href}.`, encodeURI(href),
  ...[...href].flatMap((char, i, all) => ["", encodeURIComponent(char), `%${char.charCodeAt(0).toString(16)}`].map(other => [...all.slice(0, i), other, ...all.slice(i + 1)].join(""))),
];

export function* edits(document: Json[]): Generator<Edit> {
  for (const { name, node } of change({ type: "document", content: document }, "content")) yield { name, document: node.content as Json[] };
}

export function* markdownEdits(children: Json[]): Generator<Edit> {
  for (const { name, node } of change({ type: "document", children }, "children")) yield { name, document: node.children as Json[] };
}

function* change(node: Json, content: "content" | "children"): Generator<{ name: string; node: Json }> {
  const children = (node[content] ?? []) as Json[];
  const withChildren = (list: Json[]) => ({ ...node, [content]: list });
  const text = content === "content" ? { type: "text", text: "a" } : { type: "text", value: "a" };
  const extras: Json[] = [{ type: content === "content" ? "hardBreak" : "break" }, text, { type: "paragraph", [content]: [] }, { type: "paragraph", [content]: [text] }];
  for (let i = 0; i <= children.length; i++) for (const extra of extras) yield { name: `${extra.type} put into ${node.type}`, node: withChildren([...children.slice(0, i), extra, ...children.slice(i)]) };
  for (const [i, child] of children.entries()) {
    const at = (...others: Json[]) => withChildren([...children.slice(0, i), ...others, ...children.slice(i + 1)]);
    yield { name: `${child.type} left out`, node: at() };
    yield { name: `${child.type} doubled`, node: at(child, child) };
    const next = children[i + 1];
    const both = (...others: Json[]) => withChildren([...children.slice(0, i), ...others, ...children.slice(i + 2)]);
    if (next) yield { name: `${child.type} and ${next.type} swapped`, node: both(next, child) };
    if (next && child[content]) yield { name: `${next.type} moved into ${child.type}`, node: both({ ...child, [content]: [...(child[content] as Json[]), next] }) };
    if (next?.[content] && child[content]) yield { name: `${child.type} and ${next.type} made one`, node: both({ ...child, [content]: [...(child[content] as Json[]), ...(next[content] as Json[])] }) };
    if (child[content]) yield { name: `${child.type} taken off its content`, node: at(...(child[content] as Json[])) };
    if ((child[content] as Json[] | undefined)?.length! > 1) {
      const inner = child[content] as Json[];
      yield { name: `${child.type} cut in two`, node: at({ ...child, [content]: inner.slice(0, 1) }, { ...child, [content]: inner.slice(1) }) };
    }
    for (const type of content === "content" ? ADF_TYPES : MARKDOWN_TYPES) if (type !== child.type && (type !== "inlineCode" || "value" in child)) yield { name: `${child.type} made ${type}`, node: at({ ...child, type }) };
    for (const { name, node } of change(child, content)) yield { name, node: at(node) };
    for (const key of ["text", "value"]) {
      const text = typeof child[key] === "string" ? [...child[key]] : [];
      for (let i = 1; i < text.length; i++) {
        const [start, end] = [text.slice(0, i), text.slice(i)].map(part => ({ ...child, [key]: part.join("") }));
        yield { name: `${child.type} cut in two`, node: at(start, end) };
        for (const mark of (child.marks ?? []) as Json[]) {
          const marks = (child.marks as Json[]).filter(other => other !== mark);
          yield { name: `${mark.type} left off the start of ${child.type}`, node: at({ ...start, marks }, end) };
          yield { name: `${mark.type} left off the end of ${child.type}`, node: at(start, { ...end, marks }) };
        }
      }
    }
  }
  if (node.type === "document") return;
  if (content === "content") {
    if (node.type !== "text") yield { name: `text added to ${node.type}`, node: { ...node, text: "a" } };
    for (const attribute of ["color", "title", "colspan", "order", "language", "level", "href", "width", "height", "layout", "collection", "panelType", "text", "__external"]) yield { name: `${node.type}.${attribute} added`, node: { ...node, attrs: { ...(node.attrs as object), [attribute]: 7 } } };
    for (const name of Object.keys((node.attrs as object) ?? {})) for (const value of [7, undefined]) yield { name: `${node.type}.${name} made ${value}`, node: { ...node, attrs: { ...(node.attrs as object), [name]: value } } };
    const marks = (node.marks ?? []) as Json[];
    for (const [i, mark] of marks.entries()) {
      yield { name: `${mark.type} left off`, node: { ...node, marks: marks.filter((_, j) => i !== j) } };
      yield { name: `${mark.type} made a level`, node: { ...node, marks: marks.map((other, j) => (i === j ? { type: "subsup", attrs: { type: mark.type } } : other)) } };
      yield { name: `${mark.type} given an attribute`, node: { ...node, marks: marks.map((other, j) => (i === j ? { ...mark, attrs: { ...(mark.attrs as object), color: "red" } } : other)) } };
      yield { name: `${mark.type} given another attribute`, node: { ...node, marks: marks.map((other, j) => (i === j ? { ...mark, attrs: { ...(mark.attrs as object), title: "x" } } : other)) } };
    }
    const { type, url } = (node.attrs ?? {}) as { type?: string; url?: string };
    if (url) yield { name: `${node.type} made something else with an address`, node: { type: "inlineCard", attrs: { type, url } } };
    if (url) for (const other of hrefs(url)) yield { name: "address changed", node: { ...node, attrs: { ...(node.attrs as object), url: other } } };
    if (typeof node.text === "string") {
      const others = marks.filter(mark => mark.type !== "link");
      for (const href of hrefs(node.text)) yield { name: "link to itself added", node: { ...node, marks: [...others, { type: "link", attrs: { href } }] } };
      for (const mark of marks) if (mark.type === "link") for (const href of hrefs(String((mark.attrs as { href: string }).href))) yield { name: "address changed", node: { ...node, marks: [...others, { type: "link", attrs: { href } }] } };
    }
    for (const mark of MARKS) if (!marks.some(other => other.type === mark.type)) yield { name: `${mark.type} added on ${node.type}`, node: { ...node, marks: [...marks, mark] } };
  } else {
    for (const name of ["checked", "start", "depth", "lang", "meta", "title", "url", "alt", "value", "ordered", "align", "spread", "identifier", "data", "colour"]) yield { name: `${node.type}.${name} changed`, node: { ...node, [name]: node[name] === 7 ? 8 : ["url", "value", "alt", "lang"].includes(name) ? "other" : name === "align" ? ["right"] : 7 } };
    yield { name: `${node.type}.colour made null`, node: { ...node, colour: null } };
    for (const name of ["start", "checked", "url", "depth"]) if (node[name] != null) yield { name: `${node.type}.${name} left out`, node: { ...node, [name]: undefined } };
    if (typeof node.url === "string") yield { name: "title made empty", node: { ...node, title: "" } };
    if (typeof node.url === "string") for (const url of hrefs(node.url)) yield { name: "address changed", node: { ...node, url } };
    if (Array.isArray(node.align)) for (const i of node.align.keys()) for (const side of [null, "left", "center", "right"]) yield { name: `column ${i + 1} made ${side}`, node: { ...node, align: node.align.with(i, side) } };
    if (node.type === "html") for (const value of [...TAGS, ...PAIRS]) yield { name: `tag made ${value}`, node: { ...node, value } };
  }
  for (const key of ["text", "value"]) {
    if (typeof node[key] !== "string") continue;
    const text = [...node[key]];
    const put = (name: string, value: string[]) => ({ name: `${name} in ${node.type}`, node: { ...node, [key]: value.join("") } });
    for (let i = 0; i <= text.length; i++) {
      for (const extra of ["x", " ", "\n", "\u200b", "\u00a0", "*", "中"]) yield put(`${JSON.stringify(extra)} added`, [...text.slice(0, i), extra, ...text.slice(i)]);
      if (text[i] === "\n") for (const other of [",", "~"]) yield put("line break changed", [...text.slice(0, i), other, ...text.slice(i + 1)]);
      if (i < text.length) yield put(`${/\s/.test(text[i]) ? "space" : "character"} left out`, [...text.slice(0, i), ...text.slice(i + 1)]);
    }
  }
}

// A second opinion on whether two documents mean the same, for checking `src/validator/meaning.ts`.
// It shares no code with it and works another way: it writes down every visible character
// with the place it stands in, and compares the two notes. It reads the tree as the parser
// gives it, without `src/gfm/resolve.ts`, so that is checked as well.
//
// There are two questions. `agree`: is it the closest form Jira has? `identical`: is there nothing
// at all to see that differs? A conversion has to report exactly what agrees and is not identical.
import type { Definition, List, Nodes, Root } from "mdast";
import type { AdfNode } from "../src/adf/adf.ts";

/** A block that gets its number when something in it first shows. */
class Place {
  private readonly parent: Place | undefined;
  private readonly kind: string;
  private number = 0;
  private shown = 0;

  constructor(kind: string, parent?: Place) {
    this.kind = kind;
    this.parent = parent;
  }

  get path(): string {
    if (this.parent && this.number === 0) this.number = ++this.parent.shown;
    return this.parent ? `${this.parent.path}/${this.number}${this.kind}` : "";
  }
}

/** What a line stands in. An image ends the text there, and more of it gets a place of its own. */
type Spot = { place: Place; parent?: Place };

/** How far up a text stands counts for every character, unlike other looks. */
const level = (looks: Iterable<string>) => [...looks].filter(look => look === "high" || look === "low");

/** `look` and `link` leave out what Jira cannot do. `looks`, `to` and `more` say all of it. `row` counts the lines. */
type Note = { at: string; char: string; gap: string; look: string; link: string; looks: string; to: string; more: string; row: number };

class Notes {
  readonly all: Note[] = [];
  /** Whether code in a link is still code. Wiki markup has only text there. */
  private readonly codeInLinks: boolean;
  private gap = "";
  private at = "";
  private held = "";
  /** What the next character comes after. After a character, spaces and line breaks both make the gap. */
  private after: "character" | "start" | "checkbox" | "image" = "start";
  private row = 0;
  /** The title of the link that is being noted. */
  title = "";

  constructor(codeInLinks: boolean) {
    this.codeInLinks = codeInLinks;
  }

  /** Spaces after code turn out not to be part of it. */
  release(place: Place) {
    const held = this.held;
    this.held = "";
    for (const char of held) this.space(place, char);
  }

  /** Something to see that is not text. */
  thing(place: Place, name: string, more = "") {
    this.start();
    this.all.push({ at: place.path, char: name, gap: "", look: "", link: "", looks: "", to: "", more, row: this.row });
  }

  /** One character of space. Only the ordinary ones run together. */
  private space(place: Place, char: string) {
    if (char === "\u200b") return;
    if (!" \t\r\n\f".includes(char)) this.char(place, char, new Set(), "");
    else if (this.after === "character" && this.gap === "") this.gap = " ";
  }

  /** An image inside a paragraph is on the same line as what is around it. The line breaks after it only end that line. */
  image(place: Place, url: string, more: string) {
    const { row } = this;
    this.thing(place, url, more);
    this.row = this.all.at(-1)!.row = row;
    this.after = "image";
  }

  lineBreak(place: Place) {
    this.row++;
    this.release(place);
    // An empty line at the start of a paragraph can be seen, other than spaces there. So can one after a checkbox.
    if (this.after !== "image") this.gap = `${this.gap.replaceAll(" ", "")}\n`;
  }

  /** A checkbox, and one space after it. It is one thing, so no text is the same. */
  box(place: Place, box: string) {
    this.start();
    this.char(place, box, new Set(), "");
    this.gap = " ";
    this.after = "checkbox";
  }

  /** Another paragraph in the same place. It is the first one there after an image, also with blocks in between that show nothing. */
  another() {
    if (this.after === "checkbox") return;
    const isFirst = this.all.at(-1)?.at.endsWith("image");
    this.start();
    if (!isFirst) this.gap = "\n\n";
  }

  /** `all` is every look it should have. */
  char(place: Place, char: string, looks: Set<string>, link: string, all = looks) {
    const at = place.path;
    const look = (/[*_\-+^~{}[\]|\\!?#()]/.test(char) && !looks.has("code") ? level(looks) : [...looks]).sort().join();
    // Nobody sees how a space looks.
    const seen = char.trim() !== "";
    this.all.push({ at, char, gap: this.gap, look, link: "[]|".includes(char) ? "" : link, looks: seen ? [...all].sort().join() : "", to: seen ? link : "", more: seen ? this.title : "", row: this.row });
    this.gap = "";
    this.after = "character";
    this.at = at;
  }

  start() {
    this.row++;
    this.after = "start";
    this.gap = "";
  }

  /** Marks the images after `length` notes that have company on their line, which they lose in Jira. */
  markShared(length: number) {
    // A no-break space is company, too: Jira gives it a line of its own.
    const added = this.all.slice(length);
    for (const note of added) if (note.at.endsWith("image") && added.some(other => other !== note && other.row === note.row)) note.more = `shares its line: ${note.more}`;
  }

  text(place: Place, text: string, looks: Set<string>, link: string) {
    if (looks.has("code") && (link === "" || this.codeInLinks)) {
      const code = new Set(["code", ...level(looks)]);
      // A space is part of the code only between two characters of it.
      for (const char of text) {
        if (/[\s\u200b]/.test(char)) {
          this.held += char;
          continue;
        }
        // Wiki markup cannot write these two in code. They end it there, and look like text.
        const symbol = !this.codeInLinks && (char === "\\" || char === "|");
        const inside = !symbol && this.gap === "" && this.at === place.path && this.all.at(-1)?.look === [...code].join();
        if (inside) for (const space of this.held) this.char(place, space, code, "");
        else this.release(place);
        this.held = "";
        this.char(place, char, symbol ? new Set(level(looks)) : code, link, looks);
      }
      return;
    }
    if (text !== "") this.release(place);
    const plain = new Set(looks);
    plain.delete("code");
    for (const char of text) {
      if (char.trim() === "" || char === "\u200b") this.space(place, char);
      else this.char(place, char, plain, link, looks);
    }
  }
}

/** The signs [ ] | need not be part of the link they are in, unless there is nothing else to see in it. */
function withLinksOnSigns(notes: Note[]): Note[] {
  const visible = notes.filter(note => note.char.trim() !== "");
  for (let from = 0, end = 0; from < visible.length; from = end) {
    while (end < visible.length && visible[end].to === visible[from].to && visible[end].at === visible[from].at) end++;
    const run = visible.slice(from, end);
    if (run.every(note => note.link === "")) for (const note of run) note.link = note.to;
  }
  return notes;
}

/** Names for the same code language. The first ones are for no highlighting at all. */
const LANGUAGES = [
  ["", "text", "txt", "plain", "plaintext", "none"], ["shell", "bash", "sh", "zsh", "console"], ["javascript", "js", "jsx", "mjs"], ["typescript", "ts", "tsx"],
  ["python", "py"], ["go", "golang"], ["ruby", "rb"], ["rust", "rs"], ["kotlin", "kt"], ["c++", "cpp"], ["csharp", "c#", "cs"], ["objective-c", "objc"],
  ["powershell", "ps1"], ["sql", "mysql"], ["json", "jsonc", "json5"], ["html", "htm"], ["xml", "svg"], ["sass", "scss"],
];
export function highlighting(language: unknown): string {
  const name = String(language ?? "").toLowerCase();
  return LANGUAGES.find(names => names.includes(name))?.[0] ?? name;
}

const description = (alt: unknown, title?: string | null) => JSON.stringify([String(alt ?? "").replace(/\s+/g, " ").trim(), title || ""]);

/** The address as a browser would send it, without the spaces around it. */
export function address(href: string): string {
  let out = "";
  for (const char of href.replace(/^[ \t\r\n\f]+|[ \t\r\n\f]+$/g, "")) out += /[\s[\]{}|\\^"<>`!]/.test(char) ? encodeURIComponent(char).replace("!", "%21") : char;
  out = out.replaceAll(/%([0-9a-fA-F]{2})?/g, (all, hex) => (hex ? all : "%25"));
  try {
    return `to ${new URL(out).href}`;
  } catch {
    return `to ${out}`;
  }
}

const KEYS: Record<string, string[]> = {
  linkReference: ["children", "identifier", "label", "referenceType"], definition: ["identifier", "label", "url", "title"],
  image: ["url", "alt", "title"], imageReference: ["alt", "identifier", "label", "referenceType"],
  text: ["value"], inlineCode: ["value"], html: ["value"], code: ["value", "lang", "meta"], link: ["children", "url", "title"], heading: ["children", "depth"],
  list: ["children", "ordered", "start", "spread"], listItem: ["children", "spread", "checked"], table: ["children", "align"], break: [], thematicBreak: [],
};

function onlyKnown(node: Nodes, type: string = node.type) {
  if (node.type !== type) throw new Error(node.type);
  const known = ["type", "position", ...(KEYS[type] ?? ["children"])];
  for (const [key, value] of Object.entries(node)) if (!known.includes(key) && value != null) throw new Error(`${type}.${key}`);
}

/** The first address of every name, wherever it stands. Every name that is used has to have one, also in a cell that is left out. */
function addressesIn(root: Root): Map<string, Definition> {
  const all: Definition[] = [];
  const used: string[] = [];
  JSON.stringify(root, (_, value) => {
    if (value?.type === "definition") all.push(value);
    if (value?.type === "linkReference" || value?.type === "imageReference") used.push(value.identifier);
    return value;
  });
  const addresses = new Map(all.reverse().map(definition => [definition.identifier, definition]));
  if (!used.every(name => addresses.has(name))) throw new Error("a name without an address");
  return addresses;
}

/** How text looks in a node of Markdown, or with a mark of ADF. */
const LOOKS: Record<string, string> = { strong: "bold", emphasis: "italic", em: "italic", delete: "struck", strike: "struck", underline: "under", superscript: "high", sup: "high", subscript: "low", sub: "low", code: "code" };

const onlyComments = (html: string) => /^((<!---?>|<!--(?!-?>)([^-]|-(?!-!?>))*--!?>)\s*)+$/.test(html.trim());

const MEANT_BY: Record<string, string[]> = {
  strong: ["b", "strong"], emphasis: ["i", "em"], delete: ["s", "del", "strike"], underline: ["u", "ins"], superscript: ["sup"], subscript: ["sub"], inlineCode: ["code", "kbd", "samp", "tt"],
};

/** Closes the innermost tags first, until none are left that belong together. */
function withoutTags(nodes: Nodes[]): Nodes[] {
  const nameOf = (node: Nodes) => {
    const tag = node.type === "html" ? node.value.toLowerCase().replace(/\s+>$/, ">") : "";
    const type = Object.keys(MEANT_BY).find(type => MEANT_BY[type].some(name => tag === `<${name}>` || tag === `</${name}>`));
    return { tag, type };
  };
  let before = -1;
  for (let i = 0; i < nodes.length; i++) {
    const { tag, type } = nameOf(nodes[i]);
    if (!type) continue;
    if (tag[1] !== "/" || before < 0 || nameOf(nodes[before]).tag !== tag.replace("/", "")) {
      before = tag[1] === "/" ? -1 : i;
      continue;
    }
    const inside = nodes.slice(before + 1, i);
    if (type === "inlineCode" && inside.some(node => node.type !== "text" || /[\r\n]/.test(node.value))) throw new Error("code around more than text");
    const node = type === "inlineCode" ? { type, value: inside.map(node => (node as { value: string }).value).join("") } : { type, children: inside };
    return withoutTags([...nodes.slice(0, before), node as Nodes, ...nodes.slice(i + 1)]);
  }
  return nodes;
}

/** Gives a step the blocks after it, if a list goes on counting behind them and wiki markup has to show it. */
function steps(nodes: Nodes[], join: boolean): Nodes[] {
  const visible = nodes.filter(node => {
    onlyKnown(node);
    if (node.type === "definition") return false;
    return node.type !== "html" || !onlyComments(node.value);
  });
  for (let i = 0; join && i < visible.length; i++) {
    const list = visible[i];
    if (list.type !== "list" || !list.ordered || (list.start ?? 1) !== 1) continue;
    const length = visible.slice(i + 1).findIndex(node => (node.type === "list" ? node.ordered : node.type !== "paragraph" && node.type !== "code"));
    const next = length < 0 ? undefined : visible[i + 1 + length];
    if (next?.type !== "list" || next.start !== list.children.length + 1) continue;
    const items = structuredClone(list.children);
    items.at(-1)!.children.push(...(visible.slice(i + 1, i + 1 + length) as List["children"][number]["children"]));
    visible.splice(i, length + 2, { ...list, children: [...items, ...next.children] });
    i--;
  }
  return visible;
}

/** `join` is for what wiki markup shows, which cannot number a list from 2 and has no code in links. */
export function notesOfMarkdown(root: Root, newline: "break" | "space" = "break", join = true): Note[] {
  const addresses = addressesIn(root);
  const notes = new Notes(!join);
  const lineIn = (nodes: Nodes[], spot: Spot, looks: string[], link: string) => {
    for (const node of withoutTags(nodes)) {
      onlyKnown(node);
      const { place, parent } = spot;
      if (node.type === "text") {
        node.value.split("\n").forEach((text, i) => {
          if (i > 0 && newline === "break") notes.lineBreak(place);
          else if (i > 0) notes.text(place, " ", new Set(), "");
          notes.text(place, text, new Set(looks), link);
        });
      } else if (node.type === "inlineCode") notes.text(place, node.value.split(/\r\n|\n/).join(" "), new Set([...looks, "code"]), link);
      else if (node.type === "break" || (node.type === "html" && onlyBreaks(node.value))) notes.lineBreak(place);
      else if (node.type === "html" && onlyComments(node.value)) continue;
      else if (node.type === "strong" || node.type === "emphasis" || node.type === "delete" || node.type === "underline") lineIn(node.children, spot, [...looks, LOOKS[node.type]], link);
      else if ((node.type === "superscript" || node.type === "subscript") && level(looks).length === 0) lineIn(node.children, spot, [...looks, LOOKS[node.type]], link);
      else if ((node.type === "image" || node.type === "imageReference") && parent && link === "") {
        const { url, title } = node.type === "image" ? node : addresses.get(node.identifier)!;
        notes.release(place);
        notes.image(new Place("image", parent), address(url), description(node.alt, title));
        spot.place = new Place("text", parent);
      }
      else if (node.type === "link" || node.type === "linkReference") {
        const { url, title } = node.type === "link" ? node : addresses.get(node.identifier)!;
        notes.title = title ?? "";
        lineIn(node.children, spot, looks, address(url));
        notes.title = "";
      } else throw new Error(node.type);
    }
  };
  /** Returns where a text after it would go on. */
  const wholeLine = (nodes: Nodes[], place: Place, parent?: Place): Place => {
    const spot = { place, parent };
    const { length } = notes.all;
    lineIn(nodes, spot, [], "");
    notes.release(spot.place);
    notes.markShared(length);
    return spot.place;
  };
  const blocksIn = (nodes: Nodes[], parent: Place, dense: boolean, box?: string) => {
    let line: Place | undefined;
    if (box) notes.box((line = new Place("text", parent)), box);
    for (const node of steps(nodes, join)) {
      onlyKnown(node);
      const before = notes.all.length;
      if (node.type === "paragraph") {
        const place: Place = dense && line ? line : new Place("text", parent);
        if (place === line) notes.another();
        else notes.start();
        const last = wholeLine(node.children, place, parent);
        if (notes.all.length > before) line = last;
        continue;
      }
      if (node.type === "html" && onlyBreaks(node.value)) continue;
      if (node.type === "heading") {
        notes.start();
        wholeLine(node.children, new Place(`title${node.depth}`, parent));
      } else if (node.type === "code") notes.thing(new Place("code", parent), unindented(node.value), `${highlighting(node.lang)}\n${node.value}`);
      else if (node.type === "thematicBreak") notes.thing(new Place("rule", parent), "");
      else if (node.type === "blockquote") blocksIn(node.children, new Place("quote", parent), false);
      else if (node.type === "list") {
        const list = new Place(node.ordered ? `list${node.start ?? 1}` : "bullets", parent);
        notes.thing(list, "");
        for (const item of node.children) {
          onlyKnown(item, "listItem");
          const place = new Place("item", list);
          notes.thing(place, "");
          blocksIn(item.children, place, true, item.checked == null ? undefined : item.checked ? "[x]" : "[ ]");
        }
      } else if (node.type === "table") {
        const table = new Place("table", parent);
        // To the left is how Jira shows it anyway.
        const align = (node.align ?? []).map(side => (side === "left" ? null : side));
        notes.thing(table, "", align.some(Boolean) ? align.join() : "");
        // More cells than the header has are left out.
        const width = node.children[0].children.length;
        node.children.forEach((row, i) => {
          onlyKnown(row, "tableRow");
          for (const cell of row.children) onlyKnown(cell, "tableCell");
          const line = new Place("row", table);
          for (let j = 0; j < width; j++) {
            const cell = new Place(i === 0 ? "head" : "cell", line);
            notes.thing(cell, "");
            const start = notes.all.length;
            wholeLine(row.children[j]?.children ?? [], new Place("text", cell), cell);
            if (i === 0) for (const note of notes.all.slice(start)) [note.look, note.looks] = [without(note.look, "bold"), without(note.looks, "bold")];
          }
        });
      } else throw new Error(node.type);
      if (notes.all.length > before) line = undefined;
    }
  };
  blocksIn(root.children, new Place(""), false);
  return withLinksOnSigns(notes.all);
}

/** Takes one column of spaces after the other off the code. */
function unindented(code: string): string {
  code = code.replace(/^([^\S\n]*\n)+/, "").replace(/\s+$/, "");
  const blank = (line: string) => /^\s*$/.test(line);
  while (/^[^\S\n]/.test(code) && code.split("\n").every(line => blank(line) || line[0] === code[0])) code = code.split("\n").map(line => line.slice(1)).join("\n");
  return code;
}

const onlyBreaks = (html: string) => /<br/i.test(html) && html.replaceAll(/<br\s*\/?>|\s/gi, "") === "";

const without = (look: string, name: string) => look.split(",").filter(other => other !== name).join();

/** Attributes that say nothing with this value. */
const SILENT: Record<string, unknown> = { localId: "", isNumberColumnEnabled: false, layout: "default", __autoSize: false, colspan: 1, rowspan: 1, hideLineNumbers: false };
/** What the parser says of an image it only knows the address of. */
const IMAGE: Record<string, unknown> = { localId: "", type: "external", id: "", collection: "", width: 200, height: 183, __external: false };

export function notesOfAdf(nodes: AdfNode[], codeInLinks = false): Note[] {
  const notes = new Notes(codeInLinks);
  /** Allows an attribute only if it is known to say nothing, or is read below. The same goes for text, marks and other nodes in it. */
  const check = (node: AdfNode, ...read: string[]) => {
    const silent = node.type === "media" ? IMAGE : SILENT;
    for (const [key, value] of Object.entries(node.attrs ?? {})) if (!read.includes(key) && value != null && value !== silent[key]) throw new Error(`${node.type}.${key}`);
    if (node.type !== "text" && (node.marks?.length || "text" in node)) throw new Error(`${node.type} with marks or text`);
    if (["text", "hardBreak", "media", "rule"].includes(node.type) && node.content?.length) throw new Error(`something in ${node.type}`);
  };
  const lineIn = (content: AdfNode[], place: Place, head: boolean) => {
    for (const node of content) {
      if (node.type === "hardBreak") {
        check(node, "text");
        notes.lineBreak(place);
      } else if (node.type === "text") {
        check(node);
        let link = "";
        const looks = new Set<string>();
        for (const mark of node.marks ?? []) {
          // Text in the color that all text has.
          if (mark.type === "textColor" && JSON.stringify(mark.attrs) === '{"color":"#172b4d"}') continue;
          for (const [key, value] of Object.entries(mark.attrs ?? {})) if (value != null && `${mark.type}.${key}` !== "link.href" && `${mark.type}.${key}` !== "subsup.type") throw new Error(`${mark.type}.${key}`);
          if (mark.type === "link") link = address(String(mark.attrs!.href));
          else if (mark.type === "subsup" && ["sub", "sup"].includes(String(mark.attrs?.type))) looks.add(LOOKS[String(mark.attrs!.type)]);
          else if (["strong", "em", "strike", "underline", "code"].includes(mark.type)) looks.add(LOOKS[mark.type]);
          else throw new Error(mark.type);
        }
        if (head) looks.delete("bold");
        notes.text(place, node.text!, looks, link);
      } else throw new Error(node.type);
    }
    notes.release(place);
  };
  const blocksIn = (content: AdfNode[], parent: Place, dense: boolean, head = false) => {
    let line: Place | undefined;
    for (const node of content) {
      const before = notes.all.length;
      const inner = node.content ?? [];
      if (node.type === "paragraph") {
        check(node);
        const place: Place = dense && line ? line : new Place("text", parent);
        if (place === line) notes.another();
        else notes.start();
        lineIn(inner, place, head);
        if (notes.all.length > before) line = place;
        continue;
      }
      if (node.type === "heading") {
        check(node, "level");
        notes.start();
        lineIn(inner, new Place(`title${node.attrs?.level}`, parent), head);
      } else if (node.type === "codeBlock") {
        check(node, "language");
        for (const child of inner) {
          check(child);
          if (child.type !== "text" || child.marks?.length) throw new Error(child.type);
        }
        const code = inner.map(child => child.text).join("");
        notes.thing(new Place("code", parent), unindented(code), `${highlighting(node.attrs?.language)}\n${code}`);
      } else if (node.type === "mediaSingle") {
        check(node, "layout");
        const [media, more] = inner;
        const { layout = "center" } = node.attrs ?? {};
        if (media?.type !== "media" || more || layout !== "center" || media.attrs?.type !== "external") throw new Error("image");
        check(media, "url", "alt");
        notes.thing(new Place("image", parent), address(String(media.attrs.url)), description(media.attrs.alt));
      } else if (node.type === "rule") {
        check(node);
        notes.thing(new Place("rule", parent), "");
      } else if (node.type === "blockquote") {
        check(node);
        blocksIn(inner, new Place("quote", parent), false, head);
      } else if (node.type === "bulletList" || node.type === "orderedList") {
        check(node, ...(node.type === "orderedList" ? ["order"] : []));
        const list = new Place(node.type === "orderedList" ? `list${node.attrs?.order ?? 1}` : "bullets", parent);
        notes.thing(list, "");
        for (const item of inner) {
          if (item.type !== "listItem") throw new Error(item.type);
          check(item);
          const place = new Place("item", list);
          notes.thing(place, "");
          blocksIn(item.content ?? [], place, true, head);
        }
      } else if (node.type === "table") {
        check(node);
        const table = new Place("table", parent);
        notes.thing(table, "");
        const width = Math.max(...inner.map(row => row.content!.length));
        for (const row of inner) {
          if (row.type !== "tableRow") throw new Error(row.type);
          check(row);
          const line = new Place("row", table);
          for (let j = 0; j < width; j++) {
            const cell = row.content![j];
            if (cell && cell.type !== "tableHeader" && cell.type !== "tableCell") throw new Error(cell.type);
            if (cell) check(cell);
            const place = new Place((cell ?? row.content!.at(-1)!).type === "tableHeader" ? "head" : "cell", line);
            notes.thing(place, "");
            blocksIn(cell?.content ?? [], place, true, cell?.type === "tableHeader");
          }
        }
      } else throw new Error(node.type);
      if (notes.all.length > before) line = undefined;
    }
  };
  blocksIn(nodes, new Place(""), false);
  return withLinksOnSigns(notes.all);
}

/** Whether there is nothing to see that differs. */
export function identical(meant: Note[], shown: Note[]): boolean {
  const all = (notes: Note[]) => JSON.stringify(withoutEdges(notes).map(({ at, char, gap, looks, to, more }) => [at, char, gap, looks, to, more]));
  return all(meant) === all(shown);
}

/** Spaces between two pieces of code that do not look the same are at the edge of both, so they are no code. */
function withoutEdges(notes: Note[]): Note[] {
  const isSpace = ({ char, look }: Note) => /^[\s\u200b]$/.test(char) && look.includes("code");
  const out: Note[] = [];
  let gap = "";
  for (const [i, note] of notes.entries()) {
    const [before, after] = isSpace(note) ? [notes.slice(0, i).findLast(other => !isSpace(other))!, notes.slice(i).find(other => !isSpace(other))!] : [note, note];
    const isEdge = before.looks !== after.looks || before.to !== after.to;
    if (isEdge && note.char === "\u200b") continue;
    if (isEdge && " \t\r\n\f".includes(note.char)) gap = " ";
    else {
      out.push({ ...note, gap: note.gap || gap });
      gap = "";
    }
  }
  return out;
}

/** Whether the second notes show what the first ones mean, as far as Jira can. An address that was no link may be a link to itself. */
export function agree(meant: Note[], shown: Note[]): boolean {
  const some = ({ at, char, gap, look }: Note) => JSON.stringify([at, char, gap, look]);
  return meant.length === shown.length && meant.every((note, i) => some(note) === some(shown[i]) && (note.link === shown[i].link || (note.link === "" && toItself(shown, i))));
}

function toItself(notes: Note[], i: number): boolean {
  const { link, at } = notes[i];
  if (link === "") return false;
  const touches = (note: Note | undefined) => note !== undefined && note.link === link && note.at === at;
  let from = i;
  while (notes[from].gap === "" && touches(notes[from - 1])) from--;
  let to = i + 1;
  while (touches(notes[to]) && notes[to].gap === "") to++;
  return address(notes.slice(from, to).map(note => note.char).join("")) === link;
}

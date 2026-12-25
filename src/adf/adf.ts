// Atlassian Document Format: what every conversion goes through.

export type AdfMark = { type: string; attrs?: Record<string, unknown> };
export type AdfNode = { type: string; attrs?: Record<string, unknown>; content?: AdfNode[]; text?: string; marks?: AdfMark[] };
export type AdfDocument = { type: "doc"; version: 1; content: AdfNode[] };

export const node = (type: string, content: AdfNode[], attrs?: Record<string, unknown>): AdfNode => ({ type, ...(attrs && { attrs }), content });
export const paragraph = (content: AdfNode[]) => node("paragraph", content);
export const text = (text: string, marks: AdfMark[] = []): AdfNode => ({ type: "text", text, ...(marks.length > 0 && { marks }) });
export const hardBreak: AdfNode = { type: "hardBreak" };
export const codeBlock = (code: string, language?: string | null) => node("codeBlock", code ? [text(code)] : [], language ? { language } : undefined);

export const hrefOf = (node: AdfNode): string | undefined => {
  const href = node.marks?.find(mark => mark.type === "link")?.attrs?.href;
  return href === undefined ? undefined : String(href);
};

/** The color of ordinary text, which wiki markup needs for a character that nothing else can protect. */
export const TEXT_COLOR = "#172b4d";

/** What Atlassian's isSafeUrl() lets pass. It is not `javascript:`, for one. */
const SCHEMES = new Set(["http", "https", "mailto", "tel", "ftp", "ftps", "sftp", "scp", "ssh", "git", "svn", "cvs", "mvn", "file", "smb", "xmpp", "irc", "irc6", "sip", "sips", "skype",
  "callto", "facetime", "whatsapp", "slack", "hipchat", "news", "nntp", "feed", "gopher", "telnet", "vnc", "rdp", "urn", "magnet", "itms", "notes", "sourcetree", "integrity", "dynamicsnav", "jamfselfservice"]);
/** Some of them only count with this after them. */
const WITH_HOST = new Set(["http", "https", "ftp", "ftps", "sftp", "scp", "file", "smb", "hipchat", "gopher", "integrity", "dynamicsnav", "jamfselfservice"]);

/** Whether Jira makes a link of an address, and it leads to the same place there. One without a scheme would be a page in Jira. */
export function isLinkable(href: string): boolean {
  const [, scheme = "", rest = ""] = /^([a-z\d]+):([^]+)$/i.exec(href) ?? [];
  const name = scheme.toLowerCase();
  if (name === "http" || name === "https") return /^\/\/[^\s/:?#@]/.test(rest);
  return SCHEMES.has(name) && (!WITH_HOST.has(name) || /^\/\/./.test(rest));
}

/** Whether an address is one that Jira opens, or leads to a page in Jira. A browser reads it without the line breaks and tabs in it, as `URL` does. */
export const isSafe = (href: string) => !URL.canParse(href, "https://jira") || SCHEMES.has(new URL(href, "https://jira").protocol.slice(0, -1));

/** ADF has no empty text, and joins neighbours that look the same. */
export function merge(nodes: AdfNode[]): AdfNode[] {
  const out: AdfNode[] = [];
  for (const next of nodes) {
    const last = out.at(-1);
    if (next.type !== "text") out.push(next);
    else if (last?.type === "text" && JSON.stringify(last.marks) === JSON.stringify(next.marks)) out[out.length - 1] = { ...last, text: last.text! + next.text };
    else if (next.text) out.push(next);
  }
  return out;
}

export const isCode = (node: AdfNode) => node.type === "text" && !!node.marks?.some(mark => mark.type === "code");

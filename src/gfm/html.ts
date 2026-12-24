/** What HTML shows, as far as this library reads it. All other HTML is reported. */

/** Whether there is nothing but comments. */
export const isComment = (html: string) => html.includes("<!--") && withoutComments(html).trim() === "";

/** Whether there is nothing but line breaks. */
export const isLineBreak = (html: string) => /^\s*(<br\s*\/?>\s*)+$/i.test(html);

export function withoutComments(html: string): string {
  let out = "";
  let at = 0;
  for (const [from, to] of commentsIn(html)) {
    out += html.slice(at, from);
    at = to;
  }
  return out + html.slice(at);
}

/** Where comments start and end. Browsers end one at `--!>` too, and `<!-->` is a whole one. */
export function commentsIn(html: string): [from: number, to: number][] {
  const comment = /<!--(?:-?>|[^]*?--!?>)/y;
  const found: [number, number][] = [];
  for (let start = html.indexOf("<!--"); start >= 0; start = html.indexOf("<!--", comment.lastIndex)) {
    comment.lastIndex = start;
    // If this one does not end, none after it does. Looking for each end again would take very long.
    if (!comment.test(html)) break;
    found.push([start, comment.lastIndex]);
  }
  return found;
}

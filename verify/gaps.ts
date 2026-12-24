// Where our parser is known to read something else than cmark-gfm, the parser of GitHub. docs/scope-and-limits.md has a row
// for each. An input may differ if it has one of the `signs`, and is noted then. Any other one that differs is a violation.
// An input with such a sign could hide another difference, so the signs are as narrow as they can be.

/** Under the header of a table: `| - | :-: |`. */
const DASHES = String.raw`[ \t>]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*(?:\n|$)`;
/** What a line in a quote or list can start with. */
const START = String.raw`(?:^|\n)(?:[ \t>]|[-+*][ \t]|\d+[.)][ \t]|\[[ xX]\][ \t])*`;

type Gap = { what: string; example: string; signs: RegExp };
export const GAPS: Gap[] = [
  { what: "Two backslashes before a vertical bar in a table", example: "| a |\n| - |\n| b\\\\| c |", signs: /\\\\\|/ },
  { what: "The first row of a table right under a paragraph, indented by 4 spaces or more", example: "a\n    | b |\n| - |", signs: new RegExp(String.raw`\n[ >]*(?: {4}|\t).*\n${DASHES}`) },
  { what: "A table right after a table in a quote or list", example: "> | a |\n> | - |\n| b |\n| - |", signs: new RegExp(String.raw`(?:^|\n)${DASHES}(?<=\n)(?:.+\n)+${DASHES}`) },
  { what: "The definition of a link right above a table", example: "[a]: https://e.com/\n| b |\n| - |", signs: new RegExp(String.raw`${START}\[[^\]]+\]:.*\n.+\n${DASHES}`) },
  { what: "The definition of a link right above a line of dashes", example: "[a]: https://e.com/\n---", signs: new RegExp(String.raw`${START}\[[^\]]+\]:.*\n[ \t>]*-+[ \t]*(?:\n|$)`) },
  { what: "The definition of a link in a quote, and another definition under it without `>`", example: "> [a]: https://e.com/\n  [b]: https://e.com/", signs: /(?:^|\n) {0,3}>.*\[[^\]]+\]:.*\n[ \t]*\[[^\]]+\]:/ },
  { what: "A row of a table that is only a vertical bar", example: "| a |\n| - |\n|", signs: /\n[ \t>]*\|[ \t]*(?:\n|$)/ },
  { what: "An HTML tag alone in the line after a paragraph, right above the dashes of a table", example: "a\n<br>\n| - |", signs: new RegExp(String.raw`\n[ \t>]*<[^\n]*>[ \t]*\n${DASHES}`) },
  { what: "Several lines of indented code right after a quote or list that does not end in a paragraph", example: "> # a\n    b\n    c", signs: /(?:^|\n) {0,3}(?:>|[-+*]|\d+[.)]).*\n(?: {4}|\t).*\n(?: {4}|\t)/ },
  { what: "An empty list item, then a line of only spaces, then an indented paragraph", example: "-\n  \n  a", signs: /(?:^|\n)[ \t>]*(?:[-+*]|\d+[.)])[ \t]*\n[ \t>]*[ \t]\n/ },
  { what: "A code block in a list or quote, with its fence indented by a tab", example: "- a\n\n\t```\n\tb\n\t```", signs: /\t[ \t]*(?:```|~~~)/ },
  { what: "Two spaces after a tab at the end of a line, with `{ newline: \"space\" }`", example: "a\t  \nb", signs: /\t {2,}\n/ },
  { what: "A task without text, then an empty line, then an indented paragraph", example: "- [x] \n\n  a", signs: /\[[ xX]\][ \t]+\n[ \t>]*\n/ },
  { what: "A line that would be a task, right after a quote in a list item, indented by 4 spaces or more", example: "- > a\n      - [x] b", signs: /(?:^|\n)[ \t]*(?:[-+*]|\d+.)[ \t]+>.*\n(?: {4}|\t)[ \t]*(?:[-+*]|\d+.)[ \t]+\[[ xX]\]/ },
  { what: "Code after backticks that nothing closes, from the second one of its kind on", example: "``a `b` c `d`", signs: /(?:(?<!`)`+[^`]+){4}`/ },
  { what: "Code that goes on in a line of a quote without its `>`, with spaces at the start", example: "> a `b\n    c` d", signs: /(?:^|\n) {0,3}((?:> ?)+).*\n(?:(?!\1).*\n)*(?!\1).*[ \t].*`/ },
  { what: "A backslash before an entity such as `&amp;`, in an address or the language of code", example: "[a](https://e.com/\\&amp;)", signs: /\\&[#\w]+;/ },
  { what: "An address in a link with a `(` that nothing closes, and a space after it", example: "[a](https://e.com/( )", signs: /\]\([^\s()]*\([^\s)]*[ \t\n]/ },
  { what: "The description of an image that starts with `^`", example: "![^a](https://e.com/)", signs: /!\[\^/ },
  { what: "A mail address after an address between `<` and `>`, both in the text of a link", example: "[<https://e.com/> a@b.co](https://e.com/)", signs: /\[[^\]]*<[^>]+>[^\]]*@/ },
  { what: "An invisible control character in the host name of an address, with an underscore after it", example: "https://a\u007fb_c.co", signs: /:\/\/[^\s/]*[\0-\x1f\x7f][^\s/]*_/ },
  { what: "A footnote in the first line of another one, with a second paragraph", example: "a[^1]\n\n[^1]: [^2]: b\n\n    c", signs: /\[\^[^\]]+\]:[ \t]*\[\^[^\]]+\]:/ },
  { what: "A line of only spaces in a footnote, with a paragraph after it", example: "a[^1]\n\n[^1]: b\n  \n    c", signs: /\[\^[^\]]+\]:[^]*\n[ \t>]*[ \t>]\n/ },
];

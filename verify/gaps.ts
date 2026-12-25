// Where our parser is known to read something else than cmark-gfm, the parser of GitHub. docs/scope-and-limits.md has a row
// for each. An input may differ if it has one of the `signs`, and is noted then. Any other one that differs is a violation.
// An input with such a sign could hide another difference, so the signs are as narrow as they can be.

/** Under the header of a table: `| - | :-: |`. */
const DASHES = String.raw`[ \t>]*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*(?:\n|$)`;
/** What a line in a quote or list can start with. */
const START = String.raw`(?:^|\n)(?:[ \t>]|[-+*][ \t]|\d+[.)][ \t]|\[[ xX]\][ \t])*`;

type Gap = { what: string; example: string; signs: RegExp };
export const GAPS: Gap[] = [
  { what: "A table right after a table in a quote or list", example: "> | Name |\n> | - |\n| Port |\n| - |", signs: new RegExp(String.raw`(?:^|\n)${DASHES}(?<=\n)(?:.+\n)+${DASHES}`) },
  { what: "The definition of a link right above a line of dashes", example: "[docs]: https://e.com/\n---", signs: new RegExp(String.raw`${START}\[[^\]]+\]:.*\n(?:.+\n){0,2}[ \t>]*-+[ \t]*(?:\n|$)`) },
  { what: "An empty list item, then a line of only spaces, then an indented paragraph", example: "-\n  \n  Text", signs: new RegExp(String.raw`${START}(?:[-+*]|\d+[.)])[ \t]*\n[ \t>]*[ \t]\n`) },
  { what: "A list item with only the definition of a link, then two empty lines, then an indented paragraph", example: "- [docs]: https://e.com/\n\n\n  Text", signs: new RegExp(String.raw`(?:^|\n)[ \t>]*(?:[-+*]|\d+[.)])${START.slice(START.indexOf(")") + 1)}\[[^\]]+\]:.*\n(?:.*[^ \t>\n].*\n)*[ \t>]*\n[ \t>]*\n`) },
  { what: "A code block in a list or quote, with its fence indented by a tab", example: "- Run\n\n\t```\n\tls\n\t```", signs: /\t[ \t]*(?:```|~~~)/ },
  { what: "Two spaces after a tab at the end of a line, with `{ newline: \"space\" }`", example: "one\t  \ntwo", signs: /\t {2,}\n/ },
  { what: "A task without text, then an empty line, then an indented paragraph", example: "- [x] \n\n  Text", signs: /\[[ xX]\][ \t]+\n[ \t>]*\n/ },
  { what: "A line that would be a task, right after a quote in a list item, indented by 4 spaces or more", example: "- > Quote\n      - [x] Done", signs: /(?:^|\n)[ \t]*(?:[-+*]|\d+.)[ \t]+>.*\n(?: {4}|\t)[ \t]*(?:[-+*]|\d+.)[ \t]+\[[ xX]\]/ },
  { what: "Code after backticks that nothing closes, from the second one of its kind on", example: "``a `b` c `d`", signs: /(?:(?<!`)`+[^`]+){4}`/ },
  { what: "A backslash before an entity such as `&amp;`, in an address or the language of code", example: "[Docs](https://e.com/\\&amp;)", signs: /\\&[#\w]+;/ },
  { what: "An address with a `(` that nothing closes, in a link or a definition, and a space or a new line after it", example: "[Docs](https://e.com/( )", signs: /\](?:\(|:)[\s>]*\S*?\((?:[^\s()]|\([^\s()]*\))*(?:\s|$)/ },
  { what: "The number of an invisible control character as an entity", example: "one&#1;two", signs: /&#(?:0*(?:[1-8]|11|1[4-9]|2\d|3[01]|12[7-9]|1[345]\d)|[xX]0*(?:[1-8bBeEfF]|1[\da-fA-F]|7[fF]|[89][\da-fA-F]));/ },
  { what: "The description of an image that starts with `^`", example: "![^CPU](https://e.com/)", signs: /!\[\^(?:[^]*\][([]|[^\]]*\s)/ },
  { what: "A mail address after an address between `<` and `>`, both in the text of a link", example: "[<https://e.com/> me@e.com](https://e.com/)", signs: /\[[^\]]*<[^>]+>[^\]]*@/ },
  { what: "An invisible control character in the host name of an address, with an underscore after it", example: "https://a\u007fb_c.co", signs: /:\/\/[^\s/]*[\0-\x1f\x7f][^\s/]*_/ },
  { what: "A footnote in the first line of another one, with a second paragraph", example: "Text[^1]\n\n[^1]: [^2]: Inner\n\n    More", signs: /\[\^[^\]]+\]:[ \t]*\[\^[^\]]+\]:/ },
  { what: "A line of only spaces in a footnote, with a paragraph after it", example: "Text[^1]\n\n[^1]: Note\n  \n    More", signs: /\[\^[^\]]+\]:[^]*\n[ \t>]*[ \t>]\n/ },
  { what: "A line that starts like a footnote, with another `[` in the name", example: "[^[docs]: Text", signs: /\[\^[^\]\s]*\[[^\]\s]*\]:/ },
  { what: "Brackets that start with `[^`, are no footnote, and have more in them than text of one line", example: "[^one\ntwo] end", signs: /\[\\?\^[^\]]*[\n<`!*_~[]/ },
  { what: "The mark of a footnote with an address in brackets after it", example: "Text[^1](https://e.com/)\n\n[^1]: Note", signs: /\[\^[^\]\s]+\][([]/ },
  { what: "The number of a character with 8 digits, or with 7 or 8 after an `x`", example: "&#00000065;", signs: /&#(?:\d{8}|[xX][\da-fA-F]{7,8});/ },
  { what: "The title of a link in brackets, with another `(` in it", example: "[Docs](https://e.com/ (one (two))", signs: /\](?:\(|:)\s*(?:<[^<>\n]*>|\S+)\s+\((?:\\[^]|[^()\\])*\(/ },
  { what: "A link in the text of another link, with more brackets after it", example: "[[one](https://e.com/) [two]](https://e.com/b)", signs: /\[[^]*\[[^]*\](?:\(|\[)[^]*\[[^]*\][^]*\](?:\(|\[)/ },
  { what: "A footnote that is only used in the description of an image", example: "![CPU[^1]](https://e.com/)\n\n[^1]: Note", signs: /!\[[^]*\[\^[^]*\][([]/ },
  { what: "One more sign at the end of a comment, a processing instruction or CDATA, in a line of text", example: "a <!-- b --->", signs: /--->|\?\?>|\]\]\]>/ },
  { what: "A vertical tab or a form feed, two invisible characters", example: "Name\n-\f", signs: /[|:-][ \t]*[\v\f]|[\v\f][ \t]*[|:-]|(?:\](?:\(|:)|<(?!!)|:\/\/|www\.)[^)>]*[\v\f]/ },
  { what: "The first row of a table in a quote, without the `>` of the quote and with a space before its first bar", example: "> Text\n | Port |\n> | - |", signs: /\n(?:[ \t]+\|.*\n|[ \t]*>[ \t]+\|.*\n[ \t]*>)[ \t]*>[ \t>]*[|:-]/ },
  { what: "A line without the `>` of its quote that starts with spaces, in the title of a link or after a `\\` in the description of an image", example: "> [Docs](https://e.com/ \"one\n  two\")", signs: /\](?:\(|:)[^\n]*["'(][^"')]*\n[ \t]+[^"')]*["')]|>[^]*!\[[^]*\\\n[ \t]+/ },
];

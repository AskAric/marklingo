# Jira to Markdown

Find what is in the Jira comment, and see what becomes of it in Markdown. This is the same for
`wikiToMarkdown` and `adfToMarkdown`. The signs are those of [Markdown to Jira](markdown-to-jira.md):

| | You get | In `warnings` |
| --- | --- | --- |
| ✓ | The same in Markdown | Nothing |
| ≈ | Nearly the same. A detail is different. | `approximated` |
| ✗ | Only its text or its name | `unsupported` |

## Works

- Paragraphs and line breaks
- Headings
- Bold, italics, strikethrough
- Underline, subscript and superscript, as `<u>`, `<sub>` and `<sup>`
- Bulleted, numbered and nested lists
- Tasks, as `- [x]`
- Quotes
- Tables with a header
- Code in a line, and code blocks
- Links with a full address
- Images on the web
- Rules
- Emoji

Everything else is in the tables below.

## Text

| In the Jira comment | | You get (Markdown) |
| --- | --- | --- |
| Colour of a text, or behind it | ≈ | The text |
| Alignment or indentation of a paragraph | ≈ | The paragraph |
| Remark on a part of a text | ≈ | The text |
| Mention of a person | ≈ | `@Ann`, as text. It may be only a number. |
| Date | ≈ | `2025-12-24` |
| Status | ≈ | Its text, such as `Done` |
| Icon in another colour | ≈ | The emoji in its usual colour, such as ⭐ |
| Icon that is no emoji | ✗ | Its name, such as `:bufo:` |

## Links, images and files

| In the Jira comment | | You get (Markdown) |
| --- | --- | --- |
| Link without a full address | ✗ | Its text |
| Address that is no link in Jira | ≈ | A link: `<https://e.com/a>` |
| Title of a link | ≈ | The link |
| Card for a link | ≈ | A link |
| Size, place and border of an image | ≈ | The image |
| Caption of an image | ≈ | A paragraph after it |
| Attached file or image | ✗ | Its name: `\[error.log]` |

## Blocks

| In the Jira comment | | You get (Markdown) |
| --- | --- | --- |
| Panel | ≈ | A quote |
| Collapsed section | ≈ | Its title, and what is in it |
| Text in columns | ≈ | One column after the other |
| Decisions | ≈ | A bulleted list |
| Task without a text | ≈ | The sign ☑ or ☐ |
| Task in a panel, and an open task with `[x]` in its text | ≈ | The sign ☑ or ☐ |
| Numbered list that starts at more than nine digits | ≈ | A list that starts at 1 |
| Wrapped lines of a code block | ≈ | The code block |
| Macro, and everything else | ✗ | The text in it, if there is any |
| Thousands of blocks in each other | ✗ | The text of the comment, without any formatting |

## Tables

A table in GFM always has a header, and each cell is one line.

| In the Jira comment | | You get (Markdown) |
| --- | --- | --- |
| Table without a header | ≈ | A table with an empty header |
| Ordinary cell in the first row, next to a header | ≈ | A header |
| Header in another row than the first | ≈ | Bold text |
| Merged cells | ≈ | One cell with the text, and empty ones |
| Width, colour and numbers in a table | ≈ | The table |
| List, code block, quote or heading in a cell | ≈ | `• fast<br>• safe` |
| Rule in a cell | ✗ | Nothing |
| Code in a cell with a backslash before a vertical bar | ≈ | Ordinary text |

## What marklingo cannot see in v2

marklingo only knows what Atlassian's parser finds. That parser skips the tip of a link, the place of an image, the
numbers of lines in code, and anchors, so there is no warning of them. It reads `{code}` without a language as Java.

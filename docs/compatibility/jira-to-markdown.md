# Jira to Markdown

What works in both directions, and what the signs mean, is in [Compatibility](index.md). Here is the rest of what a Jira comment
can have. It is the same for v2 and v3, unless this page names one of them.

## Also works

| In the Jira comment | You get (Markdown) |
| --- | --- |
| Task that is done | `- [x] Stop the job` |
| Icon of Jira, such as `(/)` | ✅ |
| Image with a link on it, in v3 | `[![A chart](https://e.com/chart.png)](https://e.com/)` |

In v2, an image with a link on it becomes [an image, and a link after it](#what-marklingo-cannot-see-in-v2).

## Text

| In the Jira comment | | You get (Markdown) |
| --- | --- | --- |
| Size or colour of a text, or the colour behind it | ≈ | The text |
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
| Task without a text | ≈ | `[x]` or `[ ]` as text |
| Task in a panel, and an open task with `[x]` in its text | ≈ | `[x]` or `[ ]` as text |
| Numbered list that starts at more than nine digits | ≈ | A list that starts at 1 |
| Width or wrapped lines of a code block | ≈ | The code block |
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
| Table with more than 32,768 empty cells, also from merged cells | ✗ | The text of the table, without a table |
| Width, colour and numbers in a table | ≈ | The table |
| List, code block, quote or heading in a cell | ≈ | `• fast<br>• safe` |
| Rule in a cell | ✗ | Nothing |
| Code in a cell with a backslash before a vertical bar | ≈ | Ordinary text |

## What marklingo cannot see in v2

marklingo only knows what Atlassian's official library for wiki markup finds. It skips the tip of a link, the place of an image, the
numbers of lines in code, and anchors, so there is no warning of them. It reads `{code}` without a language as Java.

It also does not see that a link is on an image. You get the image, and then a link with the wiki markup of the image as its text:

| In the Jira comment (wiki markup) | You get (Markdown) |
| --- | --- |
| `[!https://e.com/chart.png!\|https://e.com/]` | `![](https://e.com/chart.png)`<br />`[!https://e.com/chart.png!](https://e.com/)` |

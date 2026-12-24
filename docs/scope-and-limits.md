# Scope and limits

What marklingo supports, what Jira cannot show, and what nobody has tried yet.

[Compatibility](compatibility/markdown-to-jira.md) lists every feature of Markdown, and what Jira shows for it.

## What is supported

- **Markdown** is GitHub Flavored Markdown (GFM), as GitHub's own parser reads it:
  [cmark-gfm](https://github.com/github/cmark-gfm) 0.29.0.gfm.14, with tables, strikethrough, autolinks, task lists and
  footnotes.
- **Jira** is [REST v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/intro/#version) with
  [wiki markup](https://jira.atlassian.com/secure/WikiRendererHelpAction.jspa?section=all), and
  [REST v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/#version) with
  [ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/). Both work in both directions.

## What Jira cannot show

Jira cannot show some parts of GFM, such as footnotes, a heading in a quote, or HTML apart from `<br>` and
[pairs of simple tags](compatibility/markdown-to-jira.md#html-tags). They stay as you wrote them, and are reported.
[Compatibility](compatibility/markdown-to-jira.md) says what to write instead.

## What marklingo does not check

- **The length.** A comment in Jira Cloud can have
  [32,767 characters](https://support.atlassian.com/atlassian-cloud/kb/commentbodycharacterlimitexceededexception-no-message-or-the-entered-text-is-too-long-it-exceeds-the-allowed-limit-of-32-767-characters-error-message-in-jcma/).
  marklingo does not count them. In text fields with ADF, [all of the JSON counts](https://jira.atlassian.com/browse/JRACLOUD-95408),
  and [more than 1 MB](https://jira.atlassian.com/browse/JRACLOUD-98152) is refused. In v2, a live site took 65,334 characters
  of wiki markup that showed 32,667.
- **Issue keys.** Jira turns the key of an issue, such as `KEY-1`, into a link to it. Atlassian describes this for
  [Jira Data Center](https://support.atlassian.com/jira/kb/how-to-disable-jira-issue-key-being-converted-to-issue-link-when-used-in-comments-descriptions/)
  and for [Jira Cloud](https://jira.atlassian.com/browse/JRACLOUD-37224). There is no warning of it.
- **Who loads an image.** We found nothing from Atlassian about this. It may be every reader's browser. Then whoever runs the address of the image can see that somebody
  opened the ticket. Keep this in mind for text you did not write.

## What is not reported

What nobody can see, or what means the same, has no warning:

- Several spaces that count as one, and spaces at the edge of a line.
- A line break at the end of a paragraph, or next to an image.
- A paragraph, heading or quote with nothing in it.
- An empty line in a list item: before its second paragraph, or before a nested list that it starts with.
- Another name for the same language, such as `shell` for `sh`.
- Bold text in the first row of a table, which is bold already.
- Another spelling of the same address, such as `%5C` for a backslash.

## What ADF could do

ADF can hold more than marklingo writes. Atlassian documents [collapsed sections](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/expand/),
[links on images](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/media/) and
[centered text](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/) for Jira. Tasks are not in its
list. marklingo uses none of them yet, because we have not tried them in a Jira comment. If Jira refused one, the whole comment
would be lost.

## What was tested online

marklingo never connects to your Jira. It relies on code from Atlassian, and we compared that with a real Jira:

- **v2:** [the parser that Atlassian publishes](https://unpkg.com/@atlaskit/editor-wikimarkup-transformer/README.md). We posted
  143 examples to a live Jira Cloud site in December 2026, and it agreed on 142. In the other one, a list item that starts
  with a nested list, Jira has an empty line more. Jira Data Center was not tried.
- **v3:** the document model of Atlassian's editor, which says if ADF is valid. No comment has been posted through v3 yet.
  Images need a try most of all: marklingo writes them as `external`, which is in
  [Atlassian's general documentation](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/media/),
  but not in [the one for Jira](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/media/).

These spellings are only tested with the parser. No live Jira comment has used
them yet:

- An empty line in a paragraph or list item
- An empty line at the start of a paragraph
- A line break in a heading
- A line break after code in a list item
- Two empty lines after a list, table or rule
- An item that starts with a nested list
- A list in a list of its own kind
- A numbered list in another
- Headings below the second level
- Code in a language other than SQL and shell
- Code that has `{noformat}` in it
- Brackets in code
- A vertical bar in a table, or a backslash before a symbol
- A network path outside of code
- A space that does not break, in a text
- The wide space of Chinese text
- Words in brackets in bold
- Underline inside a word
- Subscript
- Superscript
- Formatting in the text of a link
- A link split at brackets
- An address that is not on the web
- A mail address
- An address that is not to be a link
- A bracket in a table cell, with one that ends it in a later cell
- The same in code
- An exclamation mark in a table cell, with another in a later cell
- The name of a macro high up
- Markdown left as it is, with many signs in a row
- An image

## Rare cases that read differently on GitHub

marklingo has to read Markdown as [cmark-gfm](https://github.com/github/cmark-gfm) does, the parser of GitHub.
`npm run verify` compares the two. They differ in these places, and there is no warning of them. All of them are rare.

| In the Markdown | GitHub | marklingo |
| --- | --- | --- |
| Two backslashes before a vertical bar in a table | The bar is text in the cell | The bar ends the cell |
| The first row of a table right under a paragraph, indented by 4 spaces or more | A table | Text |
| A table right after a table in a quote or list | A table | Text |
| The definition of a link right above a table | Text. The link does not work. | A definition |
| The definition of a link right above a line of dashes | A definition, and the dashes are text | A definition and a rule |
| The definition of a link in a quote, and another definition under it without `>` | The second one is text | Two definitions |
| A row of a table that is only a vertical bar | The table ends before it | An empty row |
| An HTML tag alone in the line after a paragraph, right above the dashes of a table | A table | HTML |
| Several lines of indented code right after a quote or list that does not end in a paragraph | One code block | Two code blocks |
| An empty list item, then a line of only spaces, then an indented paragraph | The paragraph is in the item | The paragraph is after the list |
| A code block in a list or quote, with its fence indented by a tab | A space more at the start of each line, if it is indented by a tab | The line without that space |
| Two spaces after a tab at the end of a line, with `{ newline: "space" }` | A line break | A space |
| A task without text, then an empty line, then an indented paragraph | The paragraph is after the list | The paragraph is in the task |
| A line that would be a task, right after a quote in a list item, indented by 4 spaces or more | The item around the quote is a task | An ordinary item |
| Code after backticks that nothing closes, from the second one of its kind on | Text with backticks | Code |
| Code that goes on in a line of a quote without its `>`, with spaces at the start | The spaces are in the code | One space |
| A backslash before an entity such as `&amp;`, in an address or the language of code | `&` | `&amp;` |
| An address in a link with a `(` that nothing closes, and a space after it | A link | Text |
| The description of an image that starts with `^` | `!` and a link | An image |
| A mail address after an address between `<` and `>`, both in the text of a link | A link to the mail address | A part of the outer link |
| An invisible control character in the host name of an address, with an underscore after it | Text | A link |
| A footnote in the first line of another one, with a second paragraph | The paragraph is in the outer footnote | The paragraph is in the inner footnote |
| A line of only spaces in a footnote, with a paragraph after it | The footnote ends before it | The paragraph is in the footnote |

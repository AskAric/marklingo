# Scope and limits

What marklingo supports, what Jira cannot show, and what marklingo does not check.

[Compatibility](compatibility/index.md) lists every feature, and what Jira shows for each feature.

## What is supported

- **Markdown** is GitHub Flavored Markdown (GFM), as GitHub's own parser reads it:
  [cmark-gfm](https://github.com/github/cmark-gfm) 0.29.0.gfm.14, with tables, strikethrough, autolinks, task lists and
  footnotes.
- **Jira** is [REST v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/intro/#version) with
  [wiki markup](https://jira.atlassian.com/secure/WikiRendererHelpAction.jspa?section=all), and
  [REST v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/#version) with
  [ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/).

## What Jira cannot show

Jira cannot show some parts of GFM, such as footnotes, a heading in a quote, or HTML apart from `<br>` and
[pairs of simple tags](compatibility/markdown-to-jira.md#html-tags). They stay as you wrote them, and are reported.
[Markdown to Jira](compatibility/markdown-to-jira.md) says what to write instead.

## What marklingo does not check

- **The length.** A comment in Jira Cloud can have
  [32,767 characters](https://support.atlassian.com/atlassian-cloud/kb/commentbodycharacterlimitexceededexception-no-message-or-the-entered-text-is-too-long-it-exceeds-the-allowed-limit-of-32-767-characters-error-message-in-jcma/).
  marklingo does not count them. In text fields with ADF, [all of the JSON counts](https://jira.atlassian.com/browse/JRACLOUD-95408),
  and [more than 1 MB](https://jira.atlassian.com/browse/JRACLOUD-98152) is refused.
- **The time.** A comment of 32,767 characters usually takes less than a second. A text that somebody made to be slow, such as
  `*a *a *a` with thousands of repetitions, can take more than a minute. If strangers can send you text, convert the text in a
  [worker](https://nodejs.org/api/worker_threads.html) and stop the worker after some seconds.
- **Issue keys.** Jira turns the key of an issue, such as `KEY-1`, into a link to it. Atlassian describes this for
  [Jira Data Center](https://support.atlassian.com/jira/kb/how-to-disable-jira-issue-key-being-converted-to-issue-link-when-used-in-comments-descriptions/)
  and for [Jira Cloud](https://jira.atlassian.com/browse/JRACLOUD-37224). There is no warning of it.
- **Who loads an image.** We found nothing from Atlassian about this. If the browser of every reader loads the image, the owner of
  the image's address can see that somebody opened the ticket. Keep this in mind for text that you did not write.

## What is not reported

What nobody can see, or what means the same, has no warning:

- Several spaces that count as one, and spaces at the edge of a line.
- A line break at the end of a paragraph.
- The number of line breaks next to an image: `<br>` after an image in a table can come back as `<br><br>`.
- A paragraph, heading or quote with nothing in it.
- An empty line in a list item: before its second paragraph, or before a nested list that it starts with.
- Empty lines between the items of a list. GitHub shows more space between such items.
- The line under a space at the edge of underlined text: in wiki markup, `<u>a </u>b` becomes `+a+ b`.
- Where an image stands: in ADF, marklingo writes every image as centered.
- Another kind of line end: `\r\n` in your text is `\n` in the result.
- The number of a line break: `one&#10;two`. GitHub shows a space there, and Jira a line break.
- Another name for the same language, such as `shell` for `sh`.
- Bold text in the first row of a table, which is bold already.
- Another spelling of the same address, such as `%5C` for a backslash.

## What ADF could do

ADF can hold more than marklingo writes. Atlassian documents [collapsed sections](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/expand/),
[links on images](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/media/) and
[centered text](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/) for Jira. Tasks are not in its
list. marklingo uses none of them. If your Jira refused one, the whole comment would be lost.

## What marklingo relies on

marklingo never connects to your Jira. What it knows of Jira comes from code that Atlassian publishes:

- **v2:** [the official library for wiki markup](https://unpkg.com/@atlaskit/editor-wikimarkup-transformer/README.md). Jira Data
  Center may show a comment differently.
- **v3:** [the official rules of ADF](https://www.npmjs.com/package/@atlaskit/adf-schema), which say which blocks a block can hold,
  and [the official validator](https://www.npmjs.com/package/@atlaskit/adf-utils), which checks values such as the level of a
  heading. Your Jira may still refuse a document that both accept. The most likely reason is an image: marklingo writes them as
  `external`, which is in
  [Atlassian's general documentation](https://developer.atlassian.com/platform/framework/adf-builder/reference/nodes/media/),
  but not in [the one for Jira](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/media/).

## Rare cases that read differently on GitHub

marklingo has to read Markdown as [cmark-gfm](https://github.com/github/cmark-gfm) does, the parser of GitHub.
`npm run verify` compares marklingo with cmark-gfm. These are the places where marklingo reads Markdown differently. All of them are
rare, and `warnings` does not report them.

In the examples, `·` is a space at the start or end of a line, `⇥` is a tab, `<DEL>` is the invisible control
character U+007F, and `<FF>` is a form feed.

| Markdown | GitHub | marklingo |
| --- | --- | --- |
| A table right after a table in a quote or list<br />`> \| Name \|`<br />`> \| - \|`<br />`\| Port \|`<br />`\| - \|` | Two tables | One table, then the text `\| Port \|` and `\| - \|` |
| The definition of a link right above a line of dashes<br />`[docs]: https://e.com/`<br />`---` | The text `---` | A horizontal line |
| An empty list item, then a line of only spaces, then an indented paragraph<br />`-`<br />`··`<br />`··Text` | "Text" is in the list item | "Text" is a paragraph after the list |
| A list item with only the definition of a link, then two empty lines, then an indented paragraph<br />`- [docs]: https://e.com/`<br /><br /><br />`··Text` | "Text" is a paragraph after the list | "Text" is in the list item |
| A code block in a list or quote, with its fence indented by a tab<br />`- Run`<br /><br />```` ⇥``` ````<br />`⇥ls`<br />```` ⇥``` ```` | The code is `·ls`, with a space at the start | The code is `ls` |
| Two spaces after a tab at the end of a line, with `{ newline: "space" }`<br />`one⇥··`<br />`two` | "two" is on a new line | "one two" is on one line |
| A task without text, then an empty line, then an indented paragraph<br />`- [x]·`<br /><br />`··Text` | "Text" is a paragraph after the list | "Text" is in the task |
| A line that would be a task, right after a quote in a list item, indented by 4 spaces or more<br />`- > Quote`<br />`······- [x] Done` | The item around the quote is a task | The item around the quote is no task |
| Code after backticks that nothing closes, from the second one of its kind on<br />``` ``a `b` c `d` ``` | Only `b` is code | `b` and `d` are code |
| A backslash before an entity such as `&amp;`, in an address or the language of code<br />`[Docs](https://e.com/\&amp;)` | The link leads to `https://e.com/&` | The link leads to `https://e.com/&amp;` |
| An address with a `(` that nothing closes, in a link or a definition, and a space or a new line after it<br />`[Docs](https://e.com/( )` | "Docs" is a link | "Docs" is text |
| The number of an invisible control character as an entity<br />`one&#1;two` | "onetwo", with the invisible character in it | `one�two` |
| The description of an image that starts with `^`<br />`![^CPU](https://e.com/)` | `!`, then the link "^CPU" | An image |
| A mail address after an address between `<` and `>`, both in the text of a link<br />`[<https://e.com/> me@e.com](https://e.com/)` | `me@e.com` is a link to the mail address | `me@e.com` belongs to the link to `https://e.com/` |
| An invisible control character in the host name of an address, with an underscore after it<br />`https://a<DEL>b_c.co` | Text | A link |
| A footnote in the first line of another one, with a second paragraph<br />`Text[^1]`<br /><br />`[^1]: [^2]: Inner`<br /><br />`····More` | "More" is in footnote 1 | "More" is in footnote 2 |
| A line of only spaces in a footnote, with a paragraph after it<br />`Text[^1]`<br /><br />`[^1]: Note`<br />`··`<br />`····More` | "More" is a code block after the footnote | "More" is in the footnote |
| A line that starts like a footnote, with another `[` in the name<br />`[^[docs]: Text` | The line does not show | The line is text |
| Brackets that start with `[^`, are no footnote, and have more in them than text of one line<br />`[^one`<br />`two] end` | The text `[^one] end`. The word "two" does not show. | The text `[^one` and `two] end` |
| The mark of a footnote with an address in brackets after it<br />`Text[^1](https://e.com/)`<br /><br />`[^1]: Note` | "^1" is a link to `https://e.com/` | The mark of the footnote, then text |
| The number of a character with 8 digits, or with 7 or 8 after an `x`<br />`&#00000065;` | `A` | `&#00000065;` |
| The title of a link in brackets, with another `(` in it<br />`[Docs](https://e.com/ (one (two))` | Text | A link with the title "one (two" |
| A link in the text of another link, with more brackets after it<br />`[[one](https://e.com/) [two]](https://e.com/b)` | A link in a link | Only "one" is a link |
| A footnote that is only used in the description of an image<br />`![CPU[^1]](https://e.com/)`<br /><br />`[^1]: Note` | An image, and the footnote "Note" | An image, and no footnote |
| One more sign at the end of a comment, a processing instruction or CDATA, in a line of text<br />`a <!-- b --->` | The text `a <!-- b --->` | The text "a" and a comment, which does not show |
| A vertical tab or a form feed, two invisible characters<br />`Name`<br />`-<FF>` | A table with the header "Name" | The text "Name -" |
| The first row of a table in a quote, without the `>` of the quote and with a space before its first bar<br />`> Text`<br />`·\| Port \|`<br />`> \| - \|` | The text `Text \| Port \| \| - \|` | "Text", then a table with the header "Port" |
| A line without the `>` of its quote that starts with spaces, in the title of a link or after a `\` in the description of an image<br />`> [Docs](https://e.com/ "one`<br />`··two")` | The title has the spaces before "two" | The title has no spaces before "two" |

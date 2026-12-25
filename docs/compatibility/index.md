# Compatibility

This page lists what marklingo converts exactly, from Markdown to Jira and from Jira to Markdown.

Each direction has a page for the rest:

- [Markdown to Jira](markdown-to-jira.md): what Jira shows, and what to write instead
- [Jira to Markdown](jira-to-markdown.md): what is left in Markdown

## What the signs mean

Both pages use the same signs, and `warnings` uses the same words in both directions:

| | What it means | In `warnings` |
| --- | --- | --- |
| ✓ | Markdown and Jira show the same | Nothing |
| ≈ | Markdown and Jira show nearly the same. A detail is different. | `approximated` |
| ✗ | Markdown has this and Jira does not, or Jira has this and Markdown does not. Jira gets your Markdown as you typed it, and Markdown gets only the text or the name. | `unsupported` |

## Works in both directions

| Markdown | Wiki markup (v2) | ADF (v3) |
| --- | --- | --- |
| Paragraphs and line breaks<br />`Stop.`<br />`Wait.`<br /><br />`Start.` | `Stop.`<br />`Wait.`<br /><br />`Start.` | `paragraph`<br />`hardBreak` |
| Headings<br />`## Result` | `h2. Result` | `heading` |
| Bold, italics, strikethrough<br />`**now**`<br />`*soon*`<br />`~~never~~` | `*now*`<br />`_soon_`<br />`-never-` | `strong`<br />`em`<br />`strike` |
| Underline, subscript, superscript<br />`<u>now</u>`<br />`H<sub>2</sub>O`<br />`m<sup>2</sup>` | `+now+`<br />`H{~}2{~}O`<br />`m{^}2{^}` | `underline`<br />`subsup` |
| Bulleted, numbered and nested lists<br />`- Stop`<br />`  1. Job A`<br />`  2. Job B`<br />`- Start` | `* Stop`<br />`*# Job A`<br />`*# Job B`<br />`* Start` | `bulletList`<br />`orderedList`<br />`listItem` |
| Quotes<br />`> Wait.` | `{quote}`<br />`Wait.`<br />`{quote}` | `blockquote` |
| Tables<br />`\| Job \| Time \|`<br />`\| --- \| --- \|`<br />`\| A \| 12 \|` | `\|\|Job\|\|Time\|\|`<br />`\|A\|12\|` | `table`<br />`tableRow`<br />`tableHeader`<br />`tableCell` |
| Code in a line<br />`` Run `backup`. `` | `Run {{backup}}.` | `code` |
| Code blocks<br />```` ```sql ````<br />`SELECT 1;`<br />```` ``` ```` | `{code:sql}`<br />`SELECT 1;`<br />`{code}` | `codeBlock` |
| Links and bare addresses<br />`[Log](https://e.com/)`<br />`<https://e.com/>` | `[Log\|https://e.com/]`<br />`https://e.com/` | `link` |
| Image on a line of its own<br />`![](https://e.com/a)` | `!https://e.com/a!` | `mediaSingle`<br />`media` |
| Rules<br />`---` | `----` | `rule` |

[ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/) is JSON, so the last column has only the
names in it. The whole of `## Result` is:

`{"type":"heading","attrs":{"level":2},"content":[{"type":"text","text":"Result"}]}`

---
title: Introduction
description: A TypeScript library that puts Markdown into Jira, and tells you what Jira cannot show.
---

# Put Markdown into Jira without losing text

Jira does not read Markdown. Send it `# Done`, and your team sees a numbered list: "1. Done". marklingo is a TypeScript
library that converts your Markdown into what Jira reads, and tells you what will look different.

| You write (Markdown) | Your team sees (Jira comment) | marklingo tells you |
| --- | --- | --- |
| `Restart **after** the backup.` | Restart **after** the backup. | Nothing, because it is the same |
| `- [x] Take a backup` | ☑ Take a backup | This library writes a checkbox as the sign ☑ or ☐ |
| `Read [the setup](/docs/setup.md) first.` | `Read [the setup](/docs/setup.md) first.` | Jira cannot show this link |
| `> # Rollback` | `# Rollback` in a quote | Jira cannot show this heading in a quote |

What Jira cannot show stays as you typed it. So your team can always read it.

## How do I use it?

Give it your Markdown. You get the text for Jira, and a list of what will look different:

```ts
import { markdownToWiki } from "marklingo";

const markdown = `
# Done

Restart **after** the backup.

> ## Rollback
`;

const { wiki, warnings } = markdownToWiki(markdown);
console.log(wiki);
if (warnings.length > 0) {
  console.log("------");
  console.log(warnings);
}
```

Prints:

```text
h1. Done

Restart *after* the backup.

{quote}
\## Rollback
{quote}
------
[
  {
    kind: 'unsupported',
    line: 6,
    source: '## Rollback',
    reason: 'Jira cannot show this heading in a quote'
  }
]
```

`wiki` is the text for your Jira comment. marklingo only converts, so sending it is up to your own code.
[Getting started](./getting-started.md) shows how to install marklingo, and where the result goes.

## Which function do I need?

Look at the address that your code sends to. Jira has two versions of its REST API, and each one wants another format:

| Your code sends to | Function | Format |
| --- | --- | --- |
| [REST API v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/intro/#version): `/rest/api/2/…` | `markdownToWiki` | [Wiki markup](https://jira.atlassian.com/secure/WikiRendererHelpAction.jspa?section=all), a string |
| [REST API v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/#version): `/rest/api/3/…` | `markdownToAdf` | [ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/), an object |

Both versions can do the same things. The difference, in the words of Atlassian: "version 3 provides support for the Atlassian
Document Format (ADF)".

To turn a Jira comment into Markdown, use `wikiToMarkdown` or `adfToMarkdown`. See [Jira to Markdown](./compatibility/jira-to-markdown.md).

## What if Jira cannot show something?

Nothing breaks, and no text is lost. In the example above, Jira cannot show a heading in a quote. So your team sees
`## Rollback`, just as you typed it, and `warnings` tells you the line and the reason. You can send it like that, or write that
part in another way. [Compatibility](./compatibility/markdown-to-jira.md) lists every case, and what to write instead.

## Can I trust the result?

Before you get a result, marklingo reads it the way Jira does, with code from Atlassian, the maker of Jira. Then it compares
that with your Markdown. If something is different, it is in `warnings`. If the list is empty, Jira shows the same as you wrote.
[Correctness](./correctness.md) shows this step by step.

## What does it support?

GitHub Flavored Markdown, which is the Markdown that you write on GitHub. [Scope and limits](./scope-and-limits.md) lists every
feature, and what has not been tested online yet.

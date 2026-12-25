# Put Markdown into Jira without losing text

Jira does not read Markdown. Send it `# Done`, and your team sees a numbered list: "1. Done". marklingo is a TypeScript
library that converts your Markdown into what Jira reads, and tells you what will look different.

| You write (Markdown) | Your team sees (Jira comment) | marklingo tells you |
| --- | --- | --- |
| `Restart **after** the backup.` | Restart **after** the backup. | Nothing, because it is the same |
| `- [x] Take a backup` | `- [x] Take a backup` | This library does not convert task lists |
| `Read [the setup](/docs/setup.md) first.` | `Read [the setup](/docs/setup.md) first.` | Jira cannot show this link |
| `> # Rollback` | `# Rollback` in a quote | Jira cannot show this heading in a quote |

What Jira cannot show stays as you typed it. So your team can always read it.

## How do I use marklingo?

Pass your Markdown to `markdownToWiki`. You get the text for Jira, and a list of what will look different:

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

`wiki` is the text for your Jira comment. [Getting started](./getting-started.md) shows how to install marklingo, and how your
code sends `wiki` to Jira.

## Which function do I need?

Look at the address that your code sends to. Jira has two versions of its REST API, and each version wants another format:

| Your code sends to | Function | Format |
| --- | --- | --- |
| [REST v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/intro/#version): `/rest/api/2/…` | `markdownToWiki` | [Wiki markup](https://jira.atlassian.com/secure/WikiRendererHelpAction.jspa?section=all), a string |
| [REST v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/#version): `/rest/api/3/…` | `markdownToAdf` | [ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/), an object |

REST v2 and REST v3 can do the same things. The difference, in the words of Atlassian: "version 3 provides support for the Atlassian
Document Format (ADF)".

To turn a Jira comment into Markdown, use `wikiToMarkdown` or `adfToMarkdown`. See [Jira to Markdown](./compatibility/jira-to-markdown.md).

## What if Jira cannot show a part of my Markdown?

No text is lost. In the example above, Jira cannot show a heading in a quote. So your team sees `## Rollback`, just as you typed
it, and `warnings` tells you the line and the reason. You can send the comment like that, or write the heading in another way.
[Markdown to Jira](./compatibility/markdown-to-jira.md) lists every case, and what to write instead.

## Can I trust the result?

Before you get the result, marklingo reads the result the way Jira does, with Atlassian's official libraries. Then marklingo
compares the result with your Markdown, and `warnings` lists the differences. If the list is empty, Jira shows the same as you wrote.
[Correctness](./correctness.md) shows this step by step.

## Which Markdown does marklingo support?

GitHub Flavored Markdown (GFM), which is the Markdown that you write on GitHub. [Compatibility](./compatibility/index.md) lists every
feature, and [Scope and limits](./scope-and-limits.md) lists what marklingo does not check.

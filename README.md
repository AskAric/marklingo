# marklingo

**Put Markdown into Jira without losing text.**

Jira does not read Markdown. Send it `# Done`, and your team sees a numbered list: "1. Done". marklingo is a TypeScript
library that converts your Markdown into what Jira reads, and tells you what will look different. It also converts Jira
comments into Markdown.

**[Try it online](https://askaric.github.io/marklingo/try)** · [Documentation](https://askaric.github.io/marklingo/)

| You write (Markdown) | Your team sees (Jira comment) | marklingo tells you |
| --- | --- | --- |
| `Restart **after** the backup.` | Restart **after** the backup. | Nothing, because it is the same |
| `- [x] Take a backup` | `- [x] Take a backup` | This library does not convert task lists |
| `> # Rollback` | `# Rollback` in a quote | Jira cannot show this heading in a quote |

## Install

```sh
npm install marklingo
```

You need Node 24 or later. If `npm audit` reports a vulnerability, see [Getting started](docs/getting-started.md#install).

## Use

```ts
import { markdownToWiki } from "marklingo";

const { wiki, warnings } = markdownToWiki("# Done\n\nRestart **after** the backup.\n\n> ## Rollback");
console.log(wiki);
console.log("------");
for (const { line, reason } of warnings) console.log(`Line ${line}: ${reason}`);
```

Prints:

```text
h1. Done

Restart *after* the backup.

{quote}
\## Rollback
{quote}
------
Line 5: Jira cannot show this heading in a quote
```

`wiki` is the text for your Jira comment. The function you need depends on the version of Jira's REST API that your code uses:

| Jira's REST API | Markdown to Jira | Jira to Markdown |
| --- | --- | --- |
| v2, with wiki markup | `markdownToWiki` | `wikiToMarkdown` |
| v3, with ADF (Atlassian Document Format) | `markdownToAdf` | `adfToMarkdown` |

`wikiToAdf` converts a comment from v2 to v3.

## Why you can rely on it

- **No text is lost.** What Jira cannot show stays as you typed it, such as `## Rollback` above.
- **Every result is checked before you get it.** marklingo reads the result with Atlassian's official libraries, and compares
  it with your Markdown.
- **Differences are in `warnings`,** each with its line and reason. If the list is empty, Jira shows the same as you wrote.

[Correctness](docs/correctness.md) shows how this works, and [Scope and limits](docs/scope-and-limits.md) says what is not checked.

## Learn more

- [Getting started](docs/getting-started.md): install marklingo, convert, and send the result to Jira.
- [Compatibility](docs/compatibility/index.md): what works, feature by feature.
- [Contributing](CONTRIBUTING.md): how to test a change.

## License

[Apache-2.0](LICENSE). marklingo is not affiliated with Atlassian. Jira is a trademark of Atlassian.

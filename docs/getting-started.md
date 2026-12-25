# Getting started

Install marklingo, convert your Markdown, and send the result to Jira.

## Install

```sh
npm install marklingo
```

You need Node 24 or later.

`npm audit` reports [a vulnerability in prosemirror-view](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w), a package that
comes with Atlassian's official library. The vulnerability is about pasting into an editor. marklingo does not load
prosemirror-view, so your program is not affected. To get rid of the report, add
`"overrides": { "prosemirror-view": "^1.42.3" }` to your `package.json`.

## Convert

```ts
import { markdownToWiki } from "marklingo";

const { wiki, warnings } = markdownToWiki("> # Restart\n\nRun **`backup`** first.");
console.log(wiki);
if (warnings.length > 0) {
  console.log("------");
  console.log(warnings);
}
```

Prints:

```text
{quote}
\# Restart
{quote}

Run {{backup}} first.
------
[
  {
    kind: 'unsupported',
    line: 1,
    source: '# Restart',
    reason: 'Jira cannot show this heading in a quote'
  },
  {
    kind: 'approximated',
    line: 3,
    source: '`backup`',
    reason: 'Jira shows code without other formatting'
  }
]
```

For REST v3, use `markdownToAdf`. `markdownToAdf` returns `adf`, an object, in place of `wiki`, a string.

A new line in your Markdown is a new line in Jira, as in comments on GitHub. In files on GitHub, such as a README, a new line is
only a space. To convert Markdown from a file, use `newline`:

```ts
import { markdownToWiki } from "marklingo";

const { wiki } = markdownToWiki("Stop the job.\nThen wait.", { newline: "space" });
console.log(wiki);
```

Prints:

```text
Stop the job. Then wait.
```

## Read the warnings

An empty list means that Jira shows what the Markdown means. Otherwise, each entry has a `kind`:

- `approximated`: Jira shows nearly the same. A detail is different, such as code that is not bold.
- `unsupported`: Jira cannot show this part, so Jira shows the Markdown as you wrote it.

You can send the result in each case, because no text is lost. If you want Jira to show the `unsupported` parts well, too, an AI
can rewrite them. This code makes the question for the AI:

```ts
import { markdownToWiki } from "marklingo";

const { warnings } = markdownToWiki("> # Restart\n>\n> Then wait.");
const problems = warnings
  .filter(({ kind }) => kind === "unsupported")
  .map(({ line, reason }) => `Line ${line}: ${reason}.`);
if (problems.length > 0) console.log(`Write these parts of the Markdown in another way:\n${problems.join("\n")}`);
```

Prints:

```text
Write these parts of the Markdown in another way:
Line 1: Jira cannot show this heading in a quote.
```

Then convert the answer again. [llms.txt](/llms.txt) tells an AI how to write Markdown that Jira can show.

[Markdown to Jira](compatibility/markdown-to-jira.md) lists what can be in `warnings`.

## Put the result into a comment

marklingo never connects to Jira. Your own code sends the result, for example to Jira Cloud with `fetch`:

```ts
import { markdownToWiki } from "marklingo";

const { wiki } = markdownToWiki("Restart **after** the backup.");
const login = btoa(`${process.env.JIRA_EMAIL}:${process.env.JIRA_API_TOKEN}`);

const response = await fetch("https://jira.example.com/rest/api/2/issue/KEY-1/comment", {
  method: "POST",
  headers: { Authorization: `Basic ${login}`, "Content-Type": "application/json" },
  body: JSON.stringify({ body: wiki }),
});
if (!response.ok) throw new Error(`Jira answers ${response.status}: ${await response.text()}`);
```

Write the address of your Jira in place of `https://jira.example.com`. `JIRA_EMAIL` is the mail address of your Atlassian account,
and `JIRA_API_TOKEN` is an [API token](https://developer.atlassian.com/cloud/jira/platform/basic-auth-for-rest-apis/) of this account.

This is what is different for REST v3:

| | [REST v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/api-group-issue-comments/#api-rest-api-2-issue-issueidorkey-comment-post) | [REST v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/#api-rest-api-3-issue-issueidorkey-comment-post) |
| --- | --- | --- |
| Function | `markdownToWiki` | `markdownToAdf` |
| Address | `/rest/api/2/issue/KEY-1/comment` | `/rest/api/3/issue/KEY-1/comment` |
| What you send | `{ body: wiki }` | `{ body: adf }` |

- Jira has a limit for the length, and marklingo [does not check the length](scope-and-limits.md#what-marklingo-does-not-check).
- Markdown that shows nothing, such as only an HTML comment, gives an empty `wiki`. Then there is nothing to send.

## Turn a comment into Markdown

Pass the `body` of a comment to `wikiToMarkdown` if it comes from REST v2, and to `adfToMarkdown` if it comes from REST v3.

`wikiToMarkdown` throws a `TypeError` if it gets anything but a string, and `adfToMarkdown` if it gets anything but an ADF document.

`warnings` has what Markdown cannot show, again as `approximated` or `unsupported`:

```ts
import { wikiToMarkdown } from "marklingo";

const { markdown, warnings } = wikiToMarkdown("{color:red}Stop{color} *before* you read [^error.log]");
console.log(markdown);
if (warnings.length > 0) {
  console.log("------");
  console.log(warnings);
}
```

Prints:

```text
Stop **before** you read

\[error.log]
------
[
  {
    kind: 'approximated',
    source: 'Stop',
    reason: 'Markdown cannot show the colour of a text'
  },
  {
    kind: 'unsupported',
    source: 'error.log',
    reason: 'Markdown cannot show an attached file'
  }
]
```

`source` is the part of the comment that the warning is about. There is no `line`.
[Jira to Markdown](compatibility/jira-to-markdown.md) lists what can be in `warnings`.

The Markdown may have codes for letters, such as `&#x5185;` for `内`. In `**重点：**内容`, GitHub would not show bold text, because a
letter comes right after `：**`. In `**重点：**&#x5185;容`, GitHub does.

# Getting started

## Install

```sh
npm install marklingo
```

You need Node 24 or later.

## Convert

```ts
import { markdownToWiki } from "marklingo";

const { wiki, warnings } = markdownToWiki("> # Restart\n\n- [ ] Take a backup");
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

* ☐ Take a backup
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
    source: '- [ ] Take a backup',
    reason: 'This library writes a checkbox as the sign ☑ or ☐'
  }
]
```

For REST v3, use `markdownToAdf`. It gives you `adf`, an object, in place of `wiki`, a string.

## Read the warnings

An empty list means that Jira shows what the Markdown means. Otherwise, each entry has a `kind`:

- `approximated`: it is converted, but a detail is different. You can nearly always send it.
- `unsupported`: Jira cannot show it, so it is there as you wrote it. No text is lost, so you can send this, too.

If you want it to look right, an AI can rewrite the parts that are `unsupported`. This makes the question for it:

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

Then convert the answer again. [llms.txt](/llms.txt) helps an AI to get it right the first time.

[Compatibility](compatibility/markdown-to-jira.md) has everything that can be in this list.

## Put the result into a comment

marklingo only converts. It never connects to Jira. Send the result with your own code, or with the Jira client that you
already use. It goes into `body`:

| Atlassian's documentation | `body` |
| --- | --- |
| [Add a comment, REST API v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/api-group-issue-comments/#api-rest-api-2-issue-issueidorkey-comment-post) | `wiki`, from `markdownToWiki` |
| [Add a comment, REST API v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/api-group-issue-comments/#api-rest-api-3-issue-issueidorkey-comment-post) | `adf`, from `markdownToAdf` |

Two things to look out for:

- Jira has a limit for the length, and marklingo [does not check it](scope-and-limits.md#what-marklingo-does-not-check).
- Markdown that shows nothing, such as only an HTML comment, gives an empty `wiki`. Then there is nothing to send.

## Turn a comment into Markdown

Pass the `body` of a comment to `wikiToMarkdown` if it comes from REST v2, and to `adfToMarkdown` if it comes from REST v3.

`warnings` has what Markdown cannot show, with the same two kinds as above:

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

`source` is the part of the comment that it is about. There is no `line`.
[Jira to Markdown](compatibility/jira-to-markdown.md) has everything that can be in this list.

The Markdown may have references such as `&#x5185;` in it. They keep bold working before a letter, as in
`**重点：**&#x5185;容`.

# marklingo

marklingo is a TypeScript library that converts between GitHub Flavored Markdown (GFM) and the two formats of Jira:
wiki markup (REST v2) and ADF (REST v3). What both sides have is converted exactly. What Jira cannot do is
detected, reported and documented.

```ts
import { markdownToWiki } from "marklingo";

const { wiki, warnings } = markdownToWiki("Buy **apples**\n\n- [x] Take a backup\n\n> # Later");
console.log(wiki);
for (const { line, kind, reason } of warnings) console.log(`Line ${line}, ${kind}: ${reason}`);
```

Prints:

```text
Buy *apples*

* ☑ Take a backup


{quote}
\# Later
{quote}
Line 3, approximated: This library writes a checkbox as the sign ☑ or ☐
Line 5, unsupported: Jira cannot show this heading in a quote
```

What Jira cannot show stays as you wrote it. So the result can always be sent, and no text is lost.

## Install

```sh
npm install marklingo
```

You need Node 24 or later.

`npm audit` reports [a vulnerability in prosemirror-view](https://github.com/advisories/GHSA-c8x8-7fp4-3x9w), which comes with
Atlassian's parser. It is about pasting into an editor. marklingo does not load that package.

## Functions

| Jira's REST API | From Markdown | To Markdown |
| --- | --- | --- |
| [v2](https://developer.atlassian.com/cloud/jira/platform/rest/v2/intro/#version), [wiki markup](https://jira.atlassian.com/secure/WikiRendererHelpAction.jspa?section=all) | `markdownToWiki` | `wikiToMarkdown` |
| [v3](https://developer.atlassian.com/cloud/jira/platform/rest/v3/intro/#version), [ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/) | `markdownToAdf` | `adfToMarkdown` |

`wikiToAdf` converts from v2 to v3. Each function returns its result and a list, `warnings`.

## Documentation

- [Getting started](docs/getting-started.md): install, convert, and what to do with the result.
- [Correctness](docs/correctness.md): why you can rely on an empty list of warnings.
- [Compatibility: Markdown to Jira](docs/compatibility/markdown-to-jira.md): what Jira shows for each feature of Markdown.
- [Compatibility: Jira to Markdown](docs/compatibility/jira-to-markdown.md): what Markdown cannot hold of a Jira comment.
- [Scope and limits](docs/scope-and-limits.md): what is supported, what is not checked, and what nobody has tried yet.
- [llms.txt](docs/public/llms.txt): for AI models that write Markdown for Jira.

## Scope

- **Markdown** is GFM, as GitHub's own parser reads it: [cmark-gfm](https://github.com/github/cmark-gfm) 0.29.0.gfm.14 with
  tables, strikethrough, autolinks, task lists and footnotes.
- **Jira** is REST v2 and REST v3.

## Development

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests. Takes seconds. |
| `npm run typecheck` | Checks the types. |
| `npm run verify` | Tries every input up to a size, about 2.2 million. Slow. Needs git, cmake and a C compiler. |
| `npm run verify -- full` | The same with about 41 million inputs. Takes hours. |

The website is made from `docs/`. To see it, run `npm install` and `npm run dev` in `website/`.

Start reading at `src/converter/convert.ts`, which has the steps of a conversion.

| Folder | What it does |
| --- | --- |
| `src/converter/` | Converts, and reports what is different |
| `src/validator/` | Finds out if a result is right |
| `src/gfm/`, `src/wiki/`, `src/adf/` | Read and write the three formats |
| `verify/` | The slow checks |

## License

[Apache-2.0](LICENSE)

marklingo is not affiliated with Atlassian. Jira is a trademark of Atlassian.

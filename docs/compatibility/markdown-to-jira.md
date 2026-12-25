# Markdown to Jira

What works in both directions, and what the signs mean, is in [Compatibility](index.md). Here is the rest of what you can write
in Markdown. v2 takes [wiki markup](https://jira.atlassian.com/secure/WikiRendererHelpAction.jspa?section=all), and v3 takes
[ADF](https://developer.atlassian.com/cloud/jira/platform/apis/document/structure/).

The last column of each table shows the comment where it is not ✓. If only v2 is not ✓, that is the comment in v2.
*What is different, or what to write instead, is in italics.*

## Also works

- Line breaks written as HTML: `<br>`
- Pairs of simple HTML tags, such as `<b>`. [These tags](#html-tags) work.
- HTML comments and unused link definitions: they show nothing

## Lists

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Task lists<br />`- [x] Stop the job` | ✗ | ✗ | `- [x] Stop the job`<br />*Bold text and links in it stay as you typed them, too. Use an ordinary list for them.* |
| Numbered list that starts late<br />`3. Restart` | ✗ | ✓ | `3. Restart`<br />*Start the list at 1.* |
| Numbered list that goes on after other text<br />`1. Stop`<br /><br />`Wait.`<br /><br />`2. Start` | ≈ | ✓ | 1. Stop<br />&nbsp;&nbsp;&nbsp;Wait.<br />2. Start<br />*The text between belongs to the first step, so the numbers stay right.* |
| Paragraph after a nested list<br />`- Stop`<br />`  - Job A`<br /><br />`  Then wait.` | ✗ | ✓ | `- Stop`<br />`  - Job A`<br />`  Then wait.`<br />*Put the paragraph before the nested list.* |
| List more than 20 levels deep | ✗ | ✓ | The Markdown<br />*Use fewer levels.* |

## Inside a quote or a list

In Jira, a [quote](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/blockquote/) and a
[list item](https://developer.atlassian.com/cloud/jira/platform/apis/document/nodes/listItem/) can only hold paragraphs,
lists, code blocks and images. So these stay as you typed them, inside the quote or the list:

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Heading in a quote or list<br />`> # Restart` | ✗ | ✗ | `# Restart`<br />*Use bold text, or put the heading before the quote.* |
| Quote in a quote or list<br />`- > It is slow.` | ✗ | ✗ | `> It is slow.`<br />*Put the quote after the list.* |
| Table in a quote or list<br />`> \| Job \| Time \|`<br />`> \| --- \| --- \|`<br />`> \| A \| 12 \|` | ✗ | ✗ | `\| Job \| Time \|`<br />`\| --- \| --- \|`<br />`\| A \| 12 \|`<br />*Put the table after the quote.* |
| Rule in a quote or list<br />`> ---` | ✗ | ✗ | `---`<br />*Leave it out, or put it after the quote.* |

## Links

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Link without a full address<br />`[Setup](/docs/setup.md)` | ✗ | ✗ | `[Setup](/docs/setup.md)`<br />*Write the full address: `https://…`* |
| Title of a link or image<br />`[Setup](https://example.com/ "Read me")` | ≈ | ≈ | [Setup](https://example.com/)<br />*The title is left out.* |
| Code in a link<br />``[`backup`](https://example.com/)`` | ≈ | ✓ | [backup](https://example.com/)<br />*The code is ordinary text.* |
| Brackets or vertical bar in the text of a link<br />`[[BUG-1] Slow](https://example.com/)` | ≈ | ✓ | \[[BUG-1](https://example.com/)\] [Slow](https://example.com/)<br />*The brackets are not part of the link. A link with more than 50 of these signs stays Markdown.* |
| Address with an underscore in the host name<br />`http://my_host/a` | ≈ | ✓ | [http://my_host/a](http://my_host/a)<br />*It is a link. On GitHub it is not.* |

## Images

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Image next to text<br />`Before ![CPU](https://e.com/a.png) after` | ≈ | ≈ | Before<br />(image: CPU)<br />after<br />*The image gets a line of its own.* |
| Image in a heading or link<br />`# Result ![CPU](https://e.com/a.png)` | ✗ | ✗ | Result `![CPU](https://e.com/a.png)`<br />*Put the image on a line of its own.* |
| Signs in the description of an image<br />`![CPU, 5 min](https://e.com/a.png)` | ≈ | ✓ | (image: CPU 5 min)<br />*`,` and other signs are left out of the description.* |

## Bold text and code

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Bold, italic or struck code<br />``**Run `backup` first**`` | ≈ | ≈ | **Run** `backup` **first**<br />*The code is only code, and not bold.* |
| Symbols in bold, italics, strikethrough<br />`**Size * 2**` | ≈ | ✓ | **Size** \* **2**<br />*The sign is there, but it is not bold.* |
| Backslash before a symbol in code<br />`` `a\*b` `` | ≈ | ✓ | `a`\\`*b`<br />*The backslash is ordinary text between two pieces of code.* |

## Code blocks

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Language of a code block that Jira does not know<br />```` ```mermaid ````<br />`A --> B`<br />```` ``` ```` | ≈ | ✓ | `A --> B`<br />*The code has no colours.* |
| Empty lines around the code in a code block<br />```` ``` ````<br /><br />`stop`<br /><br />```` ``` ```` | ≈ | ✓ | `stop`<br />*The empty lines are left out.* |
| Code block with all lines indented<br />```` ``` ````<br />`  if a:`<br />`    b`<br />```` ``` ```` | ≈ | ✓ | `if a:`<br />`  b`<br />*The spaces that all lines share are left out.* |
| Code block with a first line that is indented more than another line<br />```` ``` ````<br />`  stop`<br />`start`<br />```` ``` ```` | ✗ | ✓ | ```` ``` ````<br />`  stop`<br />`start`<br />```` ``` ````<br />*Begin with a line that is not indented.* |

## Tables

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Column alignment<br />`\| Job \| Time \|`<br />`\| --- \| ---: \|`<br />`\| A \| 12 \|` | ≈ | ≈ | The numbers on the left<br />*Jira gets no alignment.* |
| Vertical bar in code in a table<br />`` `ps \| wc` `` | ≈ | ✓ | `ps` \| `wc`<br />*The bar is ordinary text between two pieces of code.* |
| Table with more than 524,288 missing cells | ✗ | ✗ | The Markdown<br />*Use a smaller table. GitHub stops at the same number.* |

## Footnotes and HTML

| You write (Markdown) | v2 | v3 | Your team sees (Jira comment) |
| --- | --- | --- | --- |
| Footnotes<br />`Done[^1]`<br /><br />`[^1]: In staging.` | ✗ | ✗ | `Done[^1]`<br />`[^1]: In staging.`<br />*Put the note into the text.* |
| Collapsed sections<br />`<details>` | ✗ | ✗ | `<details>`<br />*Use a heading.* |
| Other HTML and placeholders<br />`ping <host>` | ✗ | ✗ | `ping <host>`<br />*Use code: `` `ping <host>` ``* |

### HTML tags

These work in pairs, without attributes, and inside one text:

| Tags | In Jira |
| --- | --- |
| `<b>`, `<strong>` | Bold |
| `<i>`, `<em>` | Italics |
| `<s>`, `<del>`, `<strike>` | Strikethrough |
| `<u>`, `<ins>` | Underline |
| `<sub>`, `<sup>` | Subscript, superscript |
| `<code>`, `<kbd>`, `<samp>`, `<tt>` | Code |

## Easy to get wrong

These are rules of Markdown. Jira shows the same as GitHub, so there is no warning.

| You write | You get | Write this instead |
| --- | --- | --- |
| `**重点：**内容` | The asterisks. Bold cannot end between a punctuation mark and a letter. | `**重点**：内容` |
| `https://e.com/a，然后重启` | A link to all of it. An address ends at a space. | `<https://e.com/a>，然后重启` |
| `[https://e.com/a]` | No link. | `<https://e.com/a>` |
| `[注]: 请先停止写入` | Nothing. This is the definition of a link. | `注：请先停止写入` |

A row of a table with more cells than the header loses the cells that are too many.

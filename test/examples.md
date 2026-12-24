# Examples

What the library makes of each feature, word for word. `UPDATE_DOCS=1 node --test test/docs.test.ts` writes the outputs
anew. What they mean stands in docs/compatibility/markdown-to-jira.md.

## Rules of GFM that surprise

```markdown
**重点：**内容

**重点**：内容

**完成✅**下一步
```

REST v2. Nothing is reported.

```jira
\*\*重点：\*\*内容

{*}重点{*}：内容

{*}完成✅{*}下一步
```

```markdown
见 https://e.com/a，然后重启

见 <https://e.com/a>，然后重启

[https://e.com/a] [<https://e.com/a>]
```

REST v2. Nothing is reported.

```jira
见 [https{color}{color}://e.com/a，然后重启|https://e.com/a，然后重启]

见 [https://e.com/a]，然后重启

\[https{color}{color}://e.com/a\] \[[https://e.com/a]\]
```

```markdown
[注]: 请先停止写入

然后重启。
```

REST v2. Nothing is reported.

```jira
然后重启。
```

```markdown
| Step | Time |
| --- | --- |
| Copy | 12 | with a backup |
```

REST v2. Nothing is reported.

```jira
||Step||Time||
|Copy|12|
```

## Column alignment

```markdown
| Step | Time |
| :--- | ---: |
| Copy | 12 |
```

REST v2. In `warnings`, `approximated`: This library does not align the columns of a table (line 1).

```jira
||Step||Time||
|Copy|12|
```

REST v3. In `warnings`, `approximated`: This library does not align the columns of a table (line 1).

```json
[
  {
    "type": "table",
    "content": [
      {
        "type": "tableRow",
        "content": [
          {
            "type": "tableHeader",
            "content": [{"type":"paragraph","content":[{"type":"text","text":"Step"}]}]
          },
          {
            "type": "tableHeader",
            "content": [{"type":"paragraph","content":[{"type":"text","text":"Time"}]}]
          }
        ]
      },
      {
        "type": "tableRow",
        "content": [
          {
            "type": "tableCell",
            "content": [{"type":"paragraph","content":[{"type":"text","text":"Copy"}]}]
          },
          {
            "type": "tableCell",
            "content": [{"type":"paragraph","content":[{"type":"text","text":"12"}]}]
          }
        ]
      }
    ]
  }
]
```

## Task lists

```markdown
- [x] Stop the job
- [ ] Restart
```

REST v2. In `warnings`, `approximated`: This library writes a checkbox as the sign ☑ or ☐ (line 1), This library writes a checkbox as the sign ☑ or ☐ (line 2).

```jira
* ☑ Stop the job
* ☐ Restart
```

REST v3. In `warnings`, `approximated`: This library writes a checkbox as the sign ☑ or ☐ (line 1), This library writes a checkbox as the sign ☑ or ☐ (line 2).

```json
[
  {
    "type": "bulletList",
    "content": [
      {
        "type": "listItem",
        "content": [{"type":"paragraph","content":[{"type":"text","text":"☑ Stop the job"}]}]
      },
      {
        "type": "listItem",
        "content": [{"type":"paragraph","content":[{"type":"text","text":"☐ Restart"}]}]
      }
    ]
  }
]
```

## Image next to text

```markdown
Before ![Chart](https://e.com/a.png) after
```

REST v2. In `warnings`, `approximated`: Jira shows an image on a line of its own (line 1).

```jira
Before

!https://e.com/a.png|alt=Chart!

after
```

REST v3. In `warnings`, `approximated`: Jira shows an image on a line of its own (line 1).

```json
[
  {"type":"paragraph","content":[{"type":"text","text":"Before"}]},
  {
    "type": "mediaSingle",
    "attrs": {"layout":"center"},
    "content": [{"type":"media","attrs":{"type":"external","url":"https://e.com/a.png","alt":"Chart"}}]
  },
  {"type":"paragraph","content":[{"type":"text","text":"after"}]}
]
```

## Title of a link or image

```markdown
Read the [guide](https://e.com/ "Version 2").
```

REST v2. In `warnings`, `approximated`: This library leaves out the title of a link or image (line 1).

```jira
Read the [guide|https://e.com/].
```

REST v3. In `warnings`, `approximated`: This library leaves out the title of a link or image (line 1).

```json
[
  {
    "type": "paragraph",
    "content": [
      {"type":"text","text":"Read the "},
      {"type":"text","text":"guide","marks":[{"type":"link","attrs":{"href":"https://e.com/"}}]},
      {"type":"text","text":"."}
    ]
  }
]
```

## Description of an image

```markdown
![CPU, 5 min](https://e.com/a.png)
```

REST v2. In `warnings`, `approximated`: Jira cannot hold every sign in the description of an image (line 1).

```jira
!https://e.com/a.png|alt=CPU 5 min!
```

## Formatting around code

```markdown
**Run `backup` first**
```

REST v2. In `warnings`, `approximated`: Jira shows code without other formatting (line 1).

```jira
*Run* {{backup}} *first*
```

REST v3. In `warnings`, `approximated`: Jira shows code without other formatting (line 1).

```json
[
  {
    "type": "paragraph",
    "content": [
      {"type":"text","text":"Run ","marks":[{"type":"strong"}]},
      {"type":"text","text":"backup","marks":[{"type":"code"}]},
      {"type":"text","text":" first","marks":[{"type":"strong"}]}
    ]
  }
]
```

## Signs in code

```markdown
Use `a\*b`.
```

REST v2. In `warnings`, `approximated`: Jira shows \ or | in this code as text (line 1).

```jira
Use {{{}a{}}}{color:#172b4d}\{color}{{{}*b{}}}.
```

```markdown
| Command | Use |
| --- | --- |
| `a \| b` | join |
```

REST v2. In `warnings`, `approximated`: Jira shows \ or | in this code as text (line 3).

```jira
||Command||Use||
|{{a}} {color:#172b4d}|{color} {{b}}|join|
```

## Symbols without their formatting

```markdown
**Size * 2**
```

REST v2. In `warnings`, `approximated`: Jira shows some signs in this text without their formatting (line 1).

```jira
*Size* \* *2*
```

## Code in a link

```markdown
See [`SHOW TABLES`](https://e.com/show).
```

REST v2. In `warnings`, `approximated`: This code in a link is shown as text (line 1).

```jira
See [SHOW TABLES|https://e.com/show].
```

## Brackets in the text of a link

```markdown
[[BUG-1] It is slow](https://e.com/)
```

REST v2. In `warnings`, `approximated`: Jira leaves the signs [ ] | out of this link (line 1).

```jira
\[[BUG-1|https://e.com/]\] [It is slow|https://e.com/]
```

## Address that only Jira links

```markdown
See http://my_host/status now.
```

REST v2. In `warnings`, `approximated`: Jira makes a link of this address (line 1).

```jira
See http://my_host/status now.
```

## Language of a code block

````markdown
```mermaid
graph TD
```
````

REST v2. In `warnings`, `approximated`: Jira does not show this code in its language (line 1).

```jira
{noformat}
graph TD
{noformat}
```

## Edges of a code block

````markdown
```
    a
      b
```
````

REST v2. In `warnings`, `approximated`: Jira does not show the empty lines around this code, or the indentation all of its lines share (line 1).

```jira
{noformat}
a
  b
{noformat}
```

## Numbered list that goes on after other text

```markdown
1. Stop the job

It takes a minute.

2. Restart
```

REST v2. In `warnings`, `approximated`: Jira shows these numbered lists as one (line 1).

```jira
# Stop the job
\\
It takes a minute.
# Restart
```

## Heading in a quote or list

```markdown
> # Restart
>
> Then wait.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show this heading in a quote (line 1).

```jira
{quote}
\# Restart

Then wait.
{quote}
```

REST v3. In `warnings`, `unsupported`: Jira cannot show this heading in a quote (line 1).

```json
[
  {
    "type": "blockquote",
    "content": [
      {"type":"paragraph","content":[{"type":"text","text":"# Restart"}]},
      {"type":"paragraph","content":[{"type":"text","text":"Then wait."}]}
    ]
  }
]
```

## Quote in a quote or list

```markdown
- They wrote:

  > It is slow.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show a quote in a list (line 3).

```jira
* They wrote:
\\
> It is slow.
```

REST v3. In `warnings`, `unsupported`: Jira cannot show a quote in a list (line 3).

```json
[
  {
    "type": "bulletList",
    "content": [
      {
        "type": "listItem",
        "content": [
          {"type":"paragraph","content":[{"type":"text","text":"They wrote:"}]},
          {"type":"paragraph","content":[{"type":"text","text":"> It is slow."}]}
        ]
      }
    ]
  }
]
```

```markdown
> > It is slow.
>
> Which part?
```

REST v2. In `warnings`, `unsupported`: Jira cannot show a quote in a quote (line 1).

```jira
{quote}
> It is slow.

Which part\?
{quote}
```

## Table in a quote or list

```markdown
1. Compare:

   | Size | Time |
   | --- | --- |
   | 1 | 2 |

2. Decide.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show a table in a list (line 3).

```jira
# Compare:
\\
\| Size \| Time \|
\| \-\-\- \| \-\-\- \|
\| 1 \| 2 \|
# Decide.
```

REST v3. In `warnings`, `unsupported`: Jira cannot show a table in a list (line 3).

```json
[
  {
    "type": "orderedList",
    "content": [
      {
        "type": "listItem",
        "content": [
          {"type":"paragraph","content":[{"type":"text","text":"Compare:"}]},
          {
            "type": "paragraph",
            "content": [
              {"type":"text","text":"| Size | Time |"},
              {"type":"hardBreak"},
              {"type":"text","text":"| --- | --- |"},
              {"type":"hardBreak"},
              {"type":"text","text":"| 1 | 2 |"}
            ]
          }
        ]
      },
      {
        "type": "listItem",
        "content": [{"type":"paragraph","content":[{"type":"text","text":"Decide."}]}]
      }
    ]
  }
]
```

## Rule in a quote or list

```markdown
> Before
>
> ---
>
> After
```

REST v2. In `warnings`, `unsupported`: Jira cannot show a rule in a quote (line 3).

```jira
{quote}
Before

\-\-\-

After
{quote}
```

REST v3. In `warnings`, `unsupported`: Jira cannot show a rule in a quote (line 3).

```json
[
  {
    "type": "blockquote",
    "content": [
      {"type":"paragraph","content":[{"type":"text","text":"Before"}]},
      {"type":"paragraph","content":[{"type":"text","text":"---"}]},
      {"type":"paragraph","content":[{"type":"text","text":"After"}]}
    ]
  }
]
```

## Table with too many missing cells

```ts
import { markdownToWiki } from "marklingo";

const table = `${"| a ".repeat(1000)}|\n${"| - ".repeat(1000)}|\n${"| b |\n".repeat(600)}`;
for (const { line, reason } of markdownToWiki(table).warnings) console.log(`Line ${line}: ${reason}`);
```

Prints:

```text
Line 1: Jira cannot show a table
```

## Link without a full address

```markdown
See [the setup](/docs/setup.md) and [this](sms:123).
```

REST v2. In `warnings`, `unsupported`: Jira cannot show this link (line 1), Jira cannot show this link (line 1).

```jira
See \[the setup\](/docs/setup.md) and \[this\](sms:123).
```

REST v3. In `warnings`, `unsupported`: Jira cannot show this link (line 1), Jira cannot show this link (line 1).

```json
[
  {
    "type": "paragraph",
    "content": [{"type":"text","text":"See [the setup](/docs/setup.md) and [this](sms:123)."}]
  }
]
```

## Image in a heading or link

```markdown
# Result ![Chart](https://e.com/a.png)
```

REST v2. In `warnings`, `unsupported`: Jira cannot show an image in a heading (line 1).

```jira
h1. Result \!\[Chart\](https{color}{color}://e.com/a.png)
```

REST v3. In `warnings`, `unsupported`: Jira cannot show an image in a heading (line 1).

```json
[
  {
    "type": "heading",
    "attrs": {"level":1},
    "content": [{"type":"text","text":"Result ![Chart](https://e.com/a.png)"}]
  }
]
```

```markdown
[![Chart](https://e.com/a.png)](https://e.com/)
```

REST v2. In `warnings`, `unsupported`: Jira cannot show an image in a link (line 1). In `warnings`, `approximated`: Jira leaves the signs [ ] | out of this link (line 1).

```jira
[\!|https://e.com/]\[[Chart|https://e.com/]\][(https{color}{color}://e.com/a.png)|https://e.com/]
```

## Footnotes

```markdown
It is faster now.[^1]

[^1]: Measured twice.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show a footnote (line 1), Jira cannot show a footnote (line 3).

```jira
It is faster now.\[\^1\]

\[\^1\]: Measured twice.
```

REST v3. In `warnings`, `unsupported`: Jira cannot show a footnote (line 1), Jira cannot show a footnote (line 3).

```json
[
  {"type":"paragraph","content":[{"type":"text","text":"It is faster now.[^1]"}]},
  {"type":"paragraph","content":[{"type":"text","text":"[^1]: Measured twice."}]}
]
```

## Collapsed sections

```markdown
<details>
<summary>Log</summary>

All good.

</details>
```

REST v2. In `warnings`, `unsupported`: Jira cannot show HTML (line 1), Jira cannot show HTML (line 6).

```jira
<details>
<summary>Log</summary>

All good.

</details>
```

REST v3. In `warnings`, `unsupported`: Jira cannot show HTML (line 1), Jira cannot show HTML (line 6).

```json
[
  {
    "type": "paragraph",
    "content": [
      {"type":"text","text":"<details>"},
      {"type":"hardBreak"},
      {"type":"text","text":"<summary>Log</summary>"}
    ]
  },
  {"type":"paragraph","content":[{"type":"text","text":"All good."}]},
  {"type":"paragraph","content":[{"type":"text","text":"</details>"}]}
]
```

## Other HTML and placeholders

```markdown
Run `ping <host>`, not ping <host>.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show HTML (line 1).

```jira
Run {{ping <host>}}, not ping <host>.
```

REST v3. In `warnings`, `unsupported`: Jira cannot show HTML (line 1).

```json
[
  {
    "type": "paragraph",
    "content": [
      {"type":"text","text":"Run "},
      {"type":"text","text":"ping <host>","marks":[{"type":"code"}]},
      {"type":"text","text":", not ping <host>."}
    ]
  }
]
```

```markdown
Use <abbr title="High availability">HA</abbr>.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show HTML (line 1), Jira cannot show HTML (line 1).

```jira
Use <abbr title="High availability">HA</abbr>.
```

## Numbered list that starts late

```markdown
3. Restart
4. Check
```

REST v2. In `warnings`, `unsupported`: Jira cannot show a numbered list that starts at 3 (line 1).

```jira
3. Restart
4. Check
```

## Paragraph after a nested list

```markdown
1. Prepare:
   - Stop the job
   - Take a copy

   Both take a minute.
```

REST v2. In `warnings`, `unsupported`: Jira cannot show this list item (line 1).

```jira
1. Prepare:
   \- Stop the job
   \- Take a copy
\\
   Both take a minute.
```

## List more than 20 levels deep

```ts
import { markdownToWiki } from "marklingo";

const list = Array.from({ length: 21 }, (_, i) => `${"  ".repeat(i)}- Level ${i + 1}`).join("\n");
const { wiki, warnings } = markdownToWiki(list);
console.log(wiki.split("\n").slice(-3).join("\n"));
console.log(warnings);
```

Prints:

```text
******************** Level 20
\\
\- Level 21
[
  {
    kind: 'unsupported',
    line: 21,
    source: '- Level 21',
    reason: 'Jira cannot show this list in a list'
  }
]
```

## Code block with an indented first line

````markdown
```
    indented
not indented
```
````

REST v2. In `warnings`, `unsupported`: Jira cannot show this code block (line 1).

````jira
```
    indented
not indented
```
````

## Features of GitHub that are not in GFM

```markdown
> [!NOTE]
> It costs $a^2$ :tada:
```

REST v2. Nothing is reported.

```jira
{quote}
\[\!NOTE\]
It costs $a^2$ :tada:
{quote}
```

REST v3. Nothing is reported.

```json
[
  {
    "type": "blockquote",
    "content": [
      {
        "type": "paragraph",
        "content": [
          {"type":"text","text":"[!NOTE]"},
          {"type":"hardBreak"},
          {"type":"text","text":"It costs $a^2$ :tada:"}
        ]
      }
    ]
  }
]
```

## Only the look

```jira
{color:red}Stop{color} the job.

!https://e.com/a.png|width=300!
```

Markdown. In `warnings`, `approximated`: Markdown cannot show the colour of a text (`Stop`), Markdown cannot show the size of an image (`https://e.com/a.png`).

```markdown
Stop the job.

![](https://e.com/a.png)
```

## What GFM does not have

```jira
{panel}
Ask [~jsmith] first.
{panel}
```

Markdown. In `warnings`, `approximated`: Markdown cannot show a panel (`Ask @jsmith first.`), Markdown cannot show a mention (`@jsmith`).

```markdown
> Ask @jsmith first.
```

```json
[
  {"type":"expand","attrs":{"title":"Log"},"content":[{"type":"paragraph","content":[{"type":"text","text":"All good."}]}]},
  {"type":"paragraph","content":[{"type":"status","attrs":{"text":"Done","color":"green"}}]}
]
```

Markdown. In `warnings`, `approximated`: Markdown cannot show a collapsed section (`Log All good.`), Markdown cannot show a status (`Done`).

```markdown
Log

All good.

Done
```

## Tables and their cells

```jira
|Copy|* fast
* safe|
```

Markdown. In `warnings`, `approximated`: Markdown cannot show a table without a header (`Copy fast safe`), Markdown cannot show a list in a table (`fast safe`).

```markdown
|      |                  |
| ---- | ---------------- |
| Copy | • fast<br>• safe |
```

## Attached files

```jira
See [^error.log] and !screen.png!
```

Markdown. In `warnings`, `unsupported`: Markdown cannot show an attached file (`error.log`), Markdown cannot show an attached file (`screen.png`).

```markdown
See

\[error.log]

and

\[screen.png]
```

## Links to other places

```jira
See [the other issue|/browse/KEY-1].
```

Markdown. In `warnings`, `unsupported`: Markdown cannot show a link without a full address (`/browse/KEY-1`).

```markdown
See the other issue.
```

## Addresses that become links

```json
[{"type":"paragraph","content":[{"type":"text","text":"见 https://e.com/a，然后重启"}]}]
```

Markdown. In `warnings`, `approximated`: Markdown makes a link of this address (`https://e.com/a`).

```markdown
见 <https://e.com/a>，然后重启
```

## What cannot be read

```ts
import { adfToMarkdown } from "marklingo";
import type { AdfNode } from "marklingo";

let node: AdfNode = { type: "paragraph", content: [{ type: "text", text: "Restart", marks: [{ type: "strong" }] }] };
for (let i = 0; i < 5000; i++) node = { type: "bulletList", content: [{ type: "listItem", content: [node] }] };
console.log(adfToMarkdown({ type: "doc", version: 1, content: [node] }));
```

Prints:

```text
{
  markdown: 'Restart',
  warnings: [
    {
      kind: 'unsupported',
      source: 'Restart',
      reason: 'Markdown cannot show blocks nested this deep'
    }
  ]
}
```

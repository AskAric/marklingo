# Correctness

You do not have to believe that marklingo converts correctly. Two verifications check it:

| | Online verification | Offline verification |
| --- | --- | --- |
| When | Every time you call marklingo, before you get the result | Before every release |
| With what | Your text | 2.4 million inputs |
| Question | Does the result say the same as your text? | Can you rely on the online verification? |
| If the answer is no | What went wrong stays as text, and `warnings` names it | There is no release |

So it does not matter if anybody has tested a text like yours before. marklingo verifies the result for your own text. "Online" means
during your call. The online verification runs inside marklingo, and sends nothing over the network.

On this page, **your text** is what you pass to marklingo, and **the result** is what the converter in marklingo makes of it.

## How mistakes are found

**marklingo does not trust its own converter.** Every call reads the result with code that is not part of
the converter, and compares the result with your text.

### If the converter has a mistake

Say the converter forgets bold text. This is what happens in one call:

![You typed "Then \*\*wait\*\*.", so "wait" is bold. The converter makes a mistake, and inside marklingo, the first result is "Then wait." The bold is gone. marklingo notices it, and keeps what you typed. What you get is "Then \*\*wait\*\*.", and a warning that \*\*wait\*\* was not converted.](./images/converter-mistake.svg)

The wrong result stays inside marklingo. The result that you get shows the stars in Jira, and no bold. The stars are not pretty,
but no word is lost, and the warning tells you about them.

The converter could also lose a whole word. If the converter loses the word "wait" and writes `Then .`, you also get
`Then **wait**.` and a warning that names `**wait**`. We tried both mistakes with a converter that we broke on purpose.

marklingo has no list of mistakes to look for. It only asks if the result says the same as your text. So it also finds mistakes that
nobody has ever thought of.

### If the verification has a mistake

We wrote the verification ourselves, so it can have mistakes, too. And **a program cannot find its own mistakes**. If the comparison
says "no difference", there are two possible reasons: there is no difference, or the comparison has a mistake. The comparison alone
cannot tell you which.

So every check needs a second source that does not depend on the code that is checked. If the code has a mistake, the second source
very probably does not have the same mistake. Then the answers are different, and we notice:

| Mistake | What would happen without a check | Check |
| --- | --- | --- |
| **Lost text:** the conversion loses a word, and the comparison does not notice | The word would be missing in Jira, and you would get no warning | Completeness check: on the way to Jira, marklingo looks for every letter and number of your text in the result, in the same order |
| **Wrong reading:** [micromark](#the-libraries) does not see that `**wait**` is bold | GitHub would show bold text, and Jira would not. You would get no warning, because the converter and the comparison rely on micromark. | micromark and GitHub's own [cmark-gfm](#the-libraries) read the same 1.3 million inputs. The answers have to be equal, apart from [28 rare cases](scope-and-limits.md#rare-cases-that-read-differently-on-github). |
| **Missed difference:** "wait" is bold in your text and not in the result, and the comparison does not notice | Jira would show "wait" without bold, and you would get no warning | We wrote a [second comparison program](#offline-verification). The first program and the second program check the same inputs. If their answers are different, one of the programs has a mistake, and there is no release. |
| **Weak tests:** our tests do not notice a mistake in the comparison | We would release a comparison that misses differences | [Mutation testing](#we-test-the-tests): we put mistakes into the comparison, and our tests have to notice them |

The completeness check runs in every call. The other three checks run before every release.

If the completeness check finds that a letter is missing, you get all of your Markdown as you typed it, and a warning. Only text that GitHub
does not show either may be missing, such as an HTML comment.

The verification has limits. They are in [What verification cannot tell](#what-verification-cannot-tell).

## The libraries

These libraries read and check your text and the result. This page calls them by these names:

| Library | From | What it does here |
| --- | --- | --- |
| [micromark](https://github.com/micromark/micromark) | Open source | Reads Markdown. We changed it where it did not read like GitHub. |
| [editor-wikimarkup-transformer](https://www.npmjs.com/package/@atlaskit/editor-wikimarkup-transformer) | Atlassian, official | Reads wiki markup |
| [adf-schema](https://www.npmjs.com/package/@atlaskit/adf-schema) | Atlassian, official | Has the rules that say which blocks a block can hold in ADF |
| [adf-utils](https://www.npmjs.com/package/@atlaskit/adf-utils) | Atlassian, official | Checks the values in ADF, such as the level of a heading |
| [cmark-gfm](https://github.com/github/cmark-gfm) | GitHub, official | Reads Markdown as GitHub does. Only the offline verification uses it. |

## Online verification

The converter writes a result, and four steps verify it. Take this Markdown:

```text
> # Later
>
> Then **wait**.
```

The converter writes wiki markup for v2, and ADF for v3. The wiki markup and the ADF look right:

```text
{quote}
h1. Later

Then *wait*.
{quote}
```

```text
{"type":"blockquote","content":[
  {"type":"heading","attrs":{"level":1},"content":[
    {"type":"text","text":"Later"}
  ]},
  {"type":"paragraph","content":[
    {"type":"text","text":"Then "},
    {"type":"text","text":"wait","marks":[{"type":"strong"}]},
    {"type":"text","text":"."}
  ]}
]}
```

### Step 1: Make a list of your text, and a list of the result

marklingo makes one list of the blocks in your Markdown, and another list of the blocks in the result. A list has the text of each
block and its formatting, such as bold:

- **Your Markdown** is read by micromark.
- **Wiki markup (v2)** is read by editor-wikimarkup-transformer.
- **ADF (v3)** needs no parser. ADF is JSON, and names every block already. Two libraries check if the ADF is
  valid: adf-schema refuses a heading in a quote, and adf-utils refuses a heading of level 9. Both accept an address such as
  `javascript:alert(1)` in the data of a card, so marklingo checks every address itself.

A block is not a line. The example has three lines, but only two blocks in the quote: a heading and a paragraph. The line with
only `>` is empty. It only separates the heading from the paragraph.

| Block in the quote | Your Markdown | Result for v2 | Result for v3 |
| --- | --- | --- | --- |
| First | Heading: Later | Paragraph: **LATER** | Not valid. A quote cannot hold a heading. |
| Second | Paragraph: Then **wait**. | Paragraph: Then **wait**. | Paragraph: Then **wait**. |

In v2, the heading is a paragraph in bold capitals, because editor-wikimarkup-transformer reads a heading in a quote like that. For
the wiki markup above, the library returns this ADF:

```text
{"type":"blockquote","content":[
  {"type":"paragraph","content":[
    {"type":"text","text":"LATER","marks":[{"type":"strong"}]}
  ]},
  {"type":"paragraph","content":[
    {"type":"text","text":"Then "},
    {"type":"text","text":"wait","marks":[{"type":"strong"}]},
    {"type":"text","text":"."}
  ]}
]}
```

micromark and ADF use different names. The level of a heading is `depth` in micromark, and `level` in ADF. So marklingo writes both
lists in one short form, where `h` is a heading and `p` is a paragraph. **The content of the lists comes from the libraries. Only the
short form is ours.**

The list of your Markdown:

```text
["quote",
  ["h",1,{"paragraphs":[[{"text":"Later","marks":[]}]]}],
  ["p",{"paragraphs":[[{"text":"Then ","marks":[]},
                       {"text":"wait","marks":["strong"]},
                       {"text":".","marks":[]}]]}]]
```

The list of the wiki markup (v2):

```text
["quote",
  ["p",{"paragraphs":[[{"text":"LATER","marks":["strong"]}]]}],
  ["p",{"paragraphs":[[{"text":"Then ","marks":[]},
                       {"text":"wait","marks":["strong"]},
                       {"text":".","marks":[]}]]}]]
```

The list of the ADF (v3) is equal to the list of your Markdown. But adf-schema refuses the ADF:

```text
Invalid content for node blockquote: <heading("Later"), paragraph("Then ", strong("wait
```

### Step 2: Compare the lists

The result has to be valid. Then marklingo compares the first block of your Markdown with the first block of the result, the second
block with the second block, and so on:

- **The kind of block:** a heading has to be a heading of the same level. A list has to start with the same number, and a code block
  has to have the same language.
- **The text:** every letter has to be there.
- **The formatting:** every letter has to have the same bold, italics, strikethrough, underline and code, and the same link.

If one of these is different, the block is wrong. In the example, the paragraph is right, and the heading is wrong. In v2, the
heading is a paragraph in bold capitals. In v3, the ADF is not valid.

The converter has no rule that says "no heading in a quote". Only the verification finds out.

### Step 3: Find the smallest piece of your text that goes wrong

marklingo puts each block of the quote into a quote of its own, and does steps 1 and 2 with each quote:

| Block | Alone in a quote |
| --- | --- |
| `# Later` | Wrong |
| `Then **wait**.` | Right |

If the wrong block contains smaller pieces, such as a bold word, marklingo checks each of these pieces in the same way.

### Step 4: Leave the wrong piece as you typed it, and verify again

Now `# Later` is ordinary text in the quote:

- **v2:** `\# Later`
- **v3:** `{"type":"paragraph","content":[{"type":"text","text":"# Later"}]}`

marklingo does steps 1 and 2 again with the whole new result. Then you get the new result, and `warnings` says: "Jira cannot show
this heading in a quote".

Small differences may stay in the result, such as a table column that is on the left in Jira and centered in your Markdown.
`warnings` reports them as `approximated`. Every other difference counts as wrong.

### All four directions

In every direction, marklingo reads your text and the result, and compares them. The libraries that read them are different:

| Direction | Your text is read by | The result is read by |
| --- | --- | --- |
| Markdown to wiki markup | micromark | editor-wikimarkup-transformer |
| Markdown to ADF | micromark | No parser, because ADF is JSON. adf-schema and adf-utils say if it is valid. |
| Wiki markup to Markdown | editor-wikimarkup-transformer | micromark |
| ADF to Markdown | No parser, because ADF is JSON | micromark |

If marklingo converts a block of a Jira comment to Markdown and the block goes wrong, you get the text of the block without
formatting, and a warning.

### The checks of the ADF

Two official libraries of Atlassian check the ADF. adf-schema refuses mistakes that adf-utils accepts, and adf-utils refuses
mistakes that adf-schema accepts:

| Mistake in the ADF | adf-schema | adf-utils |
| --- | --- | --- |
| A heading in a quote | Refused | Refused |
| A heading of level 9 | **Accepted** | Refused |
| An image without an address | **Accepted** | Refused |
| A letter that is subscript and superscript | Refused | **Accepted** |

marklingo checks all ADF that it writes with adf-schema and adf-utils. ProseMirror, the library that Atlassian's editor is built
with, applies the rules of adf-schema.

`wikiToAdf` does not compare your wiki markup with the ADF, so these checks matter most there. For example, wiki markup can contain
ADF between two `{adf}`. If a letter in this ADF is subscript and superscript, adf-schema refuses the ADF. Then you get the whole
comment as text, and a warning.

## Offline verification

Before every release, the online verification has to come to the same answers as cmark-gfm and as a second comparison. The second
comparison is a program that we wrote separately. It uses no code of the first comparison.

Nobody can write down the right answers for 848,000 inputs by hand. With two programs, nobody has to. If one program has a mistake,
the answers are different, and we see where to look. Only if the two programs have the same mistake, we see nothing. That is
unlikely, because we wrote them separately, but it is possible.

| What we verify | What it has to agree with | Inputs |
| --- | --- | --- |
| Markdown to wiki markup | The second comparison | 848,000 |
| Markdown to ADF | The second comparison | The same 848,000 |
| Wiki markup to Markdown | The second comparison and cmark-gfm | 66,000 |
| ADF to Markdown | The second comparison and cmark-gfm | 136,000 |
| Markdown to Jira and back | cmark-gfm and the second comparison | 18,000 |
| micromark with our changes | cmark-gfm | 1.3 million |

In the first four rows, every difference has to be in `warnings`. micromark with our changes may differ from cmark-gfm in
[28 rare cases](scope-and-limits.md#rare-cases-that-read-differently-on-github), and nowhere else.

### The format of the second program

The first program is the comparison that runs in every call. The second program is the second comparison, which only we run.

Markdown, wiki markup and ADF look different. So before a program can compare your text with the result, the program turns your text
and the result into one format. The first program and the second program use different formats:

| Program | Format | `**wait**` in this format |
| --- | --- | --- |
| First program | A list of blocks | "wait", bold |
| Second program | One line for each character | w bold, a bold, i bold, t bold |

We do not compare the list of the first program with the lines of the second program. We only compare the answers of the
programs.

The real list of the first program has bold. But imagine that we had forgotten bold in the list, and that the converter loses the
bold of "wait":

![Your text is "\*\*wait\*\*" and the result is "wait". In this example, the list of the first program has no bold. Its list of your text is "Paragraph: wait" and its list of the result is "Paragraph: wait". Its answer is "No difference". The second program writes one line for each character. For your text, the lines are "w bold, a bold, i bold, t bold", and for the result, the lines are "w, a, i, t". Its answer is "Different". The answers do not agree, so one program has a mistake, and there is no release.](./images/second-program.svg)

If the second program used the same list, the second program would forget bold, too. The answers would agree, and nobody would notice
the mistake.

### Where the inputs come from

Inputs that people write by hand only find the mistakes that people thought of. So a program makes the inputs, in two ways:

| | Short inputs | Long inputs |
| --- | --- | --- |
| How | The program tries every combination | The program picks the pieces by chance |
| Example | `*` next to `，` | `[a]: https://e.com/`, then a table, then a quote with code in it |
| Made of | Up to 3 of 38 pieces of Markdown, such as `*`, `[`, `<br>` or a line break. Also letters, signs, words, code, lists and tables. | 4 to 12 pieces |
| Finds | Every mistake that takes up to 3 of these pieces | Some of the mistakes that take more pieces |

Nobody can try every long input: 38 pieces make more than 2 million combinations of 4. So the program picks some of the long inputs, and picks
different ones for every version of marklingo. Before every release, the program tries 9 million more long inputs than the table above counts.

### We test the tests

A colleague checks your letter for typos and finds none. Is the letter right, or did your colleague not look closely? To find out,
you put a typo into the letter on purpose, and see if your colleague finds the typo.

Our tests are like this colleague. We put a mistake into the code on purpose, and run the tests:

| Tests | What this means |
| --- | --- |
| Fail | Good. The tests noticed the mistake. |
| Pass | The tests did not notice the mistake. There is no release until the tests are better. |

A program changes our comparison and our changes to micromark in more than 6,000 ways, and runs the tests after each change. The
tests may only pass if the change has no effect. The usual name for this is mutation testing.

### Run it yourself

```sh
npm run verify
```

You need the repository, git, cmake and a C compiler. The command prints the inputs that go wrong.

## What verification cannot tell

- **It is not a proof in mathematics.** The online verification runs in every call, but we could only test the online verification
  with the inputs above.
- **The libraries of Atlassian are not your Jira.** Your Jira may show the result differently, or refuse the result. See
  [what marklingo relies on](scope-and-limits.md#what-marklingo-relies-on).
- **Some differences have no warning.** In
  [28 rare cases](scope-and-limits.md#rare-cases-that-read-differently-on-github), marklingo reads Markdown differently from
  GitHub. marklingo also does not report [small differences](scope-and-limits.md#what-is-not-reported), such as an empty line in a list
  item.
- **From Jira to Markdown, a call checks less in a block that has a warning.** Take a paragraph with a red word and a bold word.
  Markdown has no colours, so there is a warning about the red word. In this paragraph, the call then only checks that no text is
  missing. It does not check that the bold word is still bold. The offline verification checks the bold word, too.

# Correctness

marklingo converts in four directions. We test each one offline, without Jira. Only a part has been tested online, on a
Jira site.

| Direction | Checked at every call | Offline tests | Online tests |
| --- | --- | --- | --- |
| [Markdown to wiki markup](#markdown-to-wiki-markup) | Yes | 747,000 inputs | 143 examples |
| [Markdown to ADF](#markdown-to-adf) | Yes | The same 747,000 | Not yet |
| [Wiki markup to Markdown](#wiki-markup-to-markdown) | Yes | 46,000 inputs | Only how Jira reads wiki markup |
| [ADF to Markdown](#adf-to-markdown) | Yes | 96,000 inputs | Not yet |

The offline tests are two commands. `npm test` takes seconds, and runs after every change. `npm run verify` is slow, and
runs before every release. It does not pick its inputs: it tries every one up to a size.

## Markdown to wiki markup

This is `markdownToWiki`, for REST v2.

**Offline**

1. **At every call**, Atlassian's own parser reads the result back, and marklingo compares it with your Markdown. See
   [the four steps](#the-four-steps-of-a-call).
2. **`npm test`** compares the wiki markup of many examples letter by letter. Then it tries 20,000 random texts.
3. **`npm run verify`** converts 747,000 inputs. A second comparison, written in another way, looks at each result. If
   something is different, there has to be a warning. If nothing is, there must be none.
4. **There and back:** it also converts 7,000 inputs to wiki markup and back to Markdown. Where there was no warning, GitHub's own
   parser has to read the same in both ends.

**Online**

1. We posted 143 examples of wiki markup to a Jira Cloud site through REST v2, in December 2026.
2. We asked the same site through REST v3 what it shows.
3. We compared that with what Atlassian's parser says. 142 are the same. In the other one, Jira has an empty line more.
4. The answers of Jira are in `test/live.json`. `npm test` compares them again each time, without Jira.

So the parser can stand for Jira in the offline tests. Some spellings were not among the 143:
[Scope and limits](scope-and-limits.md#what-was-tested-online) lists them.

## Markdown to ADF

This is `markdownToAdf`, for REST v3.

**Offline**

1. **At every call**, the document model of Atlassian's editor says whether the ADF is valid. Then marklingo compares it with
   your Markdown.
2. **`npm test`** does the same as for wiki markup, with 20,000 random texts of its own.
3. **`npm run verify`** converts the same 747,000 inputs, with the same second comparison.
4. **There and back:** the same 7,000 inputs go to ADF and back.

**Online**

Not tried yet. This is the weakest place: Atlassian's code says that the ADF is valid, but only our code says what it means.

## Wiki markup to Markdown

This is `wikiToMarkdown`. Atlassian's parser reads the comment, and our code writes the Markdown.

**Offline**

1. **At every call**, marklingo reads the Markdown back and compares it with the comment. See
   [the way back](#the-way-back).
2. **`npm test`** compares the Markdown and the warnings of many examples letter by letter.
3. **`npm run verify`** converts 46,000 pieces of wiki markup. The Markdown has to mean what Jira shows. What is missing has to be
   in `warnings`, and nothing else. For `{color:red}Stop{color}`, that is the text `Stop` and a warning about the colour.
4. **There and back:** this is the second half of the 7,000 inputs above.

**Online**

The 143 examples show that Atlassian's parser reads wiki markup as Jira does. That is the first half of this direction. The
second half, writing the Markdown, needs no Jira.

## ADF to Markdown

This is `adfToMarkdown`.

**Offline**

1. **At every call**, marklingo does the same as for wiki markup.
2. **`npm test`** has an example for each part of a document that Jira can have, such as a panel, a mention or a task.
3. **`npm run verify`** converts 96,000 documents. The rule is the same as for wiki markup. GitHub's own parser also has to see the same
   bold, italic and struck text as ours.
4. **There and back:** this is the second half of the 7,000 inputs above.

**Online**

Not tried yet. We made the documents for the tests ourselves. A comment that people wrote in Jira can have something in it that we
did not think of. Then you get its text, and a warning.

## The four steps of a call

`markdownToWiki` and `markdownToAdf` do not trust their own result. It goes through four steps before you get it.

Take `> # Later`, a heading in a quote:

| Step | Who does it | What comes out |
| --- | --- | --- |
| 1. Convert | Our code | `h1. Later` in a `{quote}`. This looks right. |
| 2. Read back | Atlassian's parser | **LATER**. This is bold text in capitals, and no heading. |
| 3. Compare | Our code | You wrote a heading, and Jira shows bold text. That is different. |

So marklingo leaves the heading as you typed it, and checks again. Now Jira shows `# Later` in a quote, and `warnings` says:
"Jira cannot show this heading in a quote".

Without steps 2 and 3, nobody would have noticed.

**1. Convert.** This is our own code, so it can have mistakes. The other steps are there to find them.

**2. Read back.** [Atlassian's own parser](https://unpkg.com/@atlaskit/editor-wikimarkup-transformer/README.md) reads the wiki
markup and says what Jira finds in it. ADF needs no reading: the document model of Atlassian's editor says whether it is valid.

**3. Compare.** `Buy **apples**` is "Buy", then "apples" in bold. Does Jira show the same? If not, marklingo looks for the
smallest part that is wrong. That part stays as you wrote it, and everything is checked again. In
`Read **this** and [the setup](/docs/setup.md)`, only the link stays as Markdown. The bold text is still bold.

**4. Look again.** Step 3 trusts our parser. If the parser skips a word, both sides of step 3 miss it, and look the
same. So step 4 goes back to the text you passed in. It looks for every letter, every number and every sign such as `，` or 😀
in what Jira shows. If one is missing, all of the Markdown is sent as it is. We know of no text for which this happens.

### The way back

`wikiToMarkdown` and `adfToMarkdown` go through the same four steps. Take a comment with the text `1. Stop`, which is no list
in Jira:

| Step | Who does it | What comes out |
| --- | --- | --- |
| 1. Convert | Our code | `1\. Stop`. Without the backslash, it would be a list. |
| 2. Read back | Our parser for GFM | The text "1. Stop" |
| 3. Compare | Our code | It is a text in Jira, too. That is the same. |
| 4. Look again | Our code | Every letter, number and sign of the comment is there. |

If a paragraph goes wrong, you get only its text, without formatting, and a warning. The rest of the comment is not touched.

Here, our own parser reads what our own code wrote. So `npm run verify` compares this parser with GitHub's own.

## What if marklingo has a mistake?

We made four mistakes on purpose, to see what happens:

| The mistake | Who notices | What you get |
| --- | --- | --- |
| The converter forgets the bold in `Buy **apples**` | Step 3 | `Buy **apples**`, as you typed it |
| The parser skips the last paragraph | Step 4. Step 3 cannot see it. | All of the Markdown, as you typed it |
| The way back forgets the bold in `Buy *apples*` | Step 3 | `Buy apples`, as text |
| The way back loses a word next to a mention | Step 4 | The whole comment as text |

Each time no text is lost, and there is a warning.

## Why it works this way

**There is no list of what Jira cannot do.** Such a list is never complete, and what is missing in it gets lost in silence.
marklingo has the opposite: a list of the few differences that are fine, such as ☑ for a checkbox. It has 13 entries for v2, and
5 of them count for v3 (`TOLERANCES` in `src/validator/blocks.ts`). Everything else is reported, also what nobody has thought
of. If we forget something, you get a warning too many, and not one too few.

**Somebody else reads our writing.** If our own code read the result back, it would make the same mistake twice, and find
nothing.

**The two sides never meet before the end.** What you meant comes straight from your Markdown, and not from the result of
step 1. Otherwise a mistake in step 1 would be on both sides.

**An empty list of warnings cannot be faked.** It is a promise, so no code can simply write `[]`. It takes a `Proof`, and only
the comparison can make one. Anything else does not compile (`src/converter/report.ts`).

## How the checks are tested

A check that never finds anything looks just like one that works. So `npm run verify` tests the checks, too:

| What we do | What has to happen |
| --- | --- |
| Break the parser and the comparison on purpose, in one place after the other | A test notices, each time |
| Compare a second time, with code that is written in another way | Both come to the same answer |
| Convert Markdown to Jira's format and all the way back | GitHub's own parser reads the same in both ends |
| Read the Markdown with GitHub's own parser | It means the same as for ours |

With the last one, `npm run verify` has about 2.2 million inputs in all.

Why a second comparison, if there is the way back? The way back only looks at documents without a warning, because the others do
not come back the same. If step 3 found fault with everything, every document would have a warning, and the way back would
have nothing to look at. The second comparison notices that.

## What is not guaranteed

This is not a proof. Atlassian's parser stands for Jira, and nobody can try every text there is.
[Scope and limits](scope-and-limits.md) says what has not been tried yet.

The way back has a weaker place. Take a paragraph with a red word and a bold word. The colour is in `warnings`. Then a call only
checks that all of the text is there, but not that the other word is still bold. `npm run verify` checks that, too.

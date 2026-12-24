# marklingo

## What this product is

marklingo is a TypeScript library that converts between GitHub Flavored Markdown and the two formats of Jira:
wiki markup (REST v2) and ADF (REST v3). What both sides have is converted exactly. What Jira cannot do is
detected, reported and documented.

## Principles

- A conversion to Jira has four steps: convert, read the result back and compare, leave what is wrong as the
  Markdown it is, and report it in `warnings`.
- What is compared last is the text that somebody wrote, not only what the parser made of it. So a mistake in this
  library cannot lose text in silence, either.
- That is the one way to treat what Jira cannot show. So the result can always be sent, and no text is lost.
- A conversion from Jira is read back and compared as well. A block that goes wrong comes as its text alone.
- `warnings` has the same two kinds in both directions: `approximated` and `unsupported`.
- Add no treatment of its own for a single feature. The exception is one that is very common and much easier to
  read that way, such as a checkbox as ☑. It is reported, too.

## Scope

- Markdown means GitHub Flavored Markdown (GFM), and nothing else. This is a hard limit.
- GFM means what [cmark-gfm](https://github.com/github/cmark-gfm) 0.29.0.gfm.14 reads with tables, strikethrough,
  autolinks, task lists and footnotes turned on. Where anything else disagrees, cmark-gfm is right: the text of a
  specification, another parser, or our own. The parser is checked against it and nothing else.
- What only the website of GitHub adds is no GFM: `@name`, `#123`, `:smile:`, `> [!NOTE]`, formulas.
- Jira means REST v2 (wiki markup) and REST v3 (ADF). Add no other target, and no abstraction for one.

## Commands

- After a change, run `npm run typecheck` and `npm test`.
- `npm run verify` is slow. Run it only when the user asks for it.

## Only with the user's explicit yes

- Contacting a real Jira site.
- Committing, pushing or publishing.

Never read a `.env` file.

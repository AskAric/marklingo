// What a reader sees: the text, how it looks, and the blocks around it. A conversion is
// right exactly when what Jira shows means the same as the Markdown, so this file is the
// one part of the library that has to be trusted. Nothing here may be skipped in silence:
// a node or attribute this file does not know never means the same as anything.
//
// These differences never count, because nobody can see them, or because both sides mean the same:
//
//   Spaces     Several ordinary spaces are one, as in HTML. Spaces have no look: neither
//              formatting nor code nor a link counts on them. Zero-width spaces are nothing.
//   Edges      Spaces at the edge of a line are nothing, and so are line breaks at the end of a
//              paragraph or next to an image. An empty line at the start of a paragraph can be seen.
//   Paragraphs In a list item or table cell, the next paragraph comes after a blank line.
//   Empty      A paragraph, heading or quote that shows nothing is nothing.
//   Code       In a line of text, a line ending in code is a space, as in CommonMark. The
//              language of a block may have another name, such as sh for shell.
//   Tables     A header cell is bold already. Columns are on the left unless they say otherwise.
//              Cells that the header does not have are nothing.
//   Links      Addresses may differ in percent-encoding. A link with nothing to see in it is nothing.
//   HTML       <br> is a line break. A comment is nothing, because nobody was to see it.
//
// The differences in TOLERANCES can be seen. Whoever compares says which of them are allowed.
//
// Pairs of simple tags such as <b> are formatting. `resolve` finds them, and the addresses of links.
//
// Wiki markup cannot number a list from 2. So before a comparison with it, `resolve` can join
// a list with the one it goes on counting, and what stands between them belongs to the step before.
export { TOLERANCES } from "./blocks.ts";
export type { Meaning, Tolerance, Tolerated } from "./blocks.ts";
export { same } from "./compare.ts";
export { ofAdf } from "./of-adf.ts";
export { ofMarkdown } from "./of-gfm.ts";

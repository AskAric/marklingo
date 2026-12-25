// Bold, italics and strikethrough as GitHub reads them. micromark differs from cmark-gfm, the parser of GitHub, in this:
//
// - It follows a newer CommonMark, where symbols are punctuation: `**完成✅**下一步`, `**a→**b` and `~~价格￥~~元` are not
//   formatted. In GFM only ASCII symbols are punctuation, and all others are like letters.
// - cmark-gfm looks past a `~` next to `*` and `_`.
// - cmark-gfm finds the pairs of `*`, `_` and `~` together, from left to right: `*a* ~~b *c~~ d*`. micromark finds those
//   of `~` on their own.
// - micromark forgets how long a run of signs was once a part of it is used, which decides what else it can pair with.
//
// So what a run can do and which ones are a pair is decided here, and micromark only makes the nodes.
import type { Construct, Event, Extension, Resolver, Token } from "micromark-util-types";
import { attention } from "micromark-core-commonmark";
import { gfm } from "micromark-extension-gfm";

/** GFM 2.1. */
export const SPACE = /[\t\n\f\r\p{Zs}]/u;
export const PUNCTUATION = /[$+<=>^`|~\p{P}]/u;

/** Whether it is a run of `*`, `_` or `~` that is not in a pair yet. */
const isRun = ([, { type }]: Event) => type === "attentionSequence" || type === "strikethroughSequenceTemporary";

/** Says of a run of `*`, `_` or `~` if it can open or close: GFM 6.4, and scan_delims() of cmark-gfm. */
const flanked = (construct: Construct): Construct => ({
  ...construct,
  // micromark asks again for what is in every pair. With many pairs in each other that would take very long.
  resolveAll: (events, context) => (events.some(isRun) ? strikethrough.resolveAll!(attention.resolveAll!(inPairs(events, context), context), context) : events),
  tokenize(effects, ok, nok) {
    return construct.tokenize.call(this, effects, code => {
      const run = this.events.at(-1)![1];
      const sign = this.sliceSerialize(run)[0];
      // What is left and right of it in its line.
      let left = this.sliceSerialize({ start: { ...run.start, _bufferIndex: 0 }, end: run.start });
      let right = run.end._bufferIndex < 0 ? "" : this.sliceSerialize({ start: run.end, end: { ...run.end, _bufferIndex: Infinity } });
      // `*` and `_` look past a `~` next to them.
      while (sign !== "~" && left.endsWith("~")) left = left.slice(0, -1);
      if (sign !== "~") right = right.replace(/^~+/, "");
      const [before = " ", after = " "] = [[...left.slice(-2)].at(-1), [...right.slice(0, 2)][0]];
      const opens = !SPACE.test(after) && (!PUNCTUATION.test(after) || SPACE.test(before) || PUNCTUATION.test(before));
      const closes = !SPACE.test(before) && (!PUNCTUATION.test(before) || SPACE.test(after) || PUNCTUATION.test(after));
      run._open = opens && (sign !== "_" || !closes || PUNCTUATION.test(before));
      run._close = closes && (sign !== "_" || !opens || PUNCTUATION.test(after));
      return ok(code);
    }, nok);
  },
});

/** Cuts the runs into parts that belong to one pair each, so that micromark finds these pairs: process_emphasis() of cmark-gfm. */
const inPairs: Resolver = (events, context) => {
  type Run = { token: Token; at: number; size: number; sign: string; closes: Token[]; opens: Token[] };
  const left = ({ token }: Run) => token.end.offset - token.start.offset;
  const moved = (point: Token["start"], by: number) => ({ ...point, column: point.column + by, offset: point.offset + by, _bufferIndex: point._bufferIndex + by });
  const runs = new Map<Token, Run>();
  const open: Run[] = [];
  // Before this one there is nothing for a run of that sign and size.
  const searched = new Map<string, number>();
  for (const event of events) {
    const [kind, token] = event;
    if (kind === "exit" || !isRun(event)) continue;
    const run: Run = { token, at: runs.size, size: token.end.offset - token.start.offset, sign: context.sliceSerialize(token)[0], closes: [], opens: [] };
    runs.set(token, run);
    const like = run.sign + (run.size % 3);
    while (token._close && left(run) > 0) {
      const from = searched.get(like) ?? 0;
      // Rules 9 and 10 of GFM 6.4: how long two runs may be together.
      const fits = (one: Run) => one.sign === run.sign && (!(token._open || one.token._close) || run.size % 3 === 0 || (one.size + run.size) % 3 !== 0);
      const found = open.findLastIndex(one => one.at < from || fits(one));
      if (found < 0 || open[found].at < from) {
        searched.set(like, run.at);
        break;
      }
      // What has been opened since then is text, and so are both of `~a~~`.
      const [opener] = open.splice(found);
      if (run.sign === "~" && opener.size !== run.size) token._open = token._close = false;
      else {
        const used = Math.min(left(opener), left(run), 2);
        const [start, end] = [moved(opener.token.end, -used), moved(token.start, used)];
        opener.opens.unshift({ type: token.type, _open: true, start, end: opener.token.end });
        run.closes.push({ type: token.type, _close: true, start: token.start, end });
        [opener.token.end, token.start] = [start, end];
        if (left(opener) > 0) open.push(opener);
      }
    }
    if (token._open && left(run) > 0) open.push(run);
  }
  const cut = events.flatMap((event): Event[] => {
    const run = runs.get(event[1]);
    if (!run || event[0] === "exit") return run ? [] : [event];
    run.token.type = "data";
    return [...run.closes, ...(left(run) > 0 ? [run.token] : []), ...run.opens].flatMap((part): Event[] => [["enter", part, context], ["exit", part, context]]);
  });
  // micromark holds on to the array it gave.
  events.length = 0;
  for (const event of cut) events.push(event);
  return events;
};

const strikethrough = [gfm().text!["~".charCodeAt(0)]!].flat()[0];
const starred = flanked(attention);

export const emphasis: Extension = {
  text: { ["*".charCodeAt(0)]: starred, ["_".charCodeAt(0)]: starred, ["~".charCodeAt(0)]: flanked(strikethrough) },
  // What is in a link or in other formatting.
  insideSpan: { null: [starred] },
};

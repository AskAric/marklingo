// How a construct of micromark takes in what it knows from the source already, without a state of its own for each sign.
import type { Code, Effects, State, TokenType } from "micromark-util-types";

declare module "micromark-util-types" {
  /** Those of ours, and those of tables. */
  interface TokenTypeMap {
    address: "address";
    taskMarker: "taskMarker";
    tableHead: "tableHead";
    tableRow: "tableRow";
    tableDelimiterRow: "tableDelimiterRow";
    tableCellDivider: "tableCellDivider";
    tableDelimiterMarker: "tableDelimiterMarker";
    tableDelimiterFiller: "tableDelimiterFiller";
  }
}

/** A kind of token, and what it has in it: so many signs, or other tokens. */
export type Part = [type: TokenType, inside: number | Part[]];

/** What a tab stands for, after the tab itself. It is no sign of its own in the source. */
const REST_OF_TAB = -1;
export const isLineEnd = (code: Code) => code === null || code < -2;
export const isSpace = (code: Code) => code === -2 || code === REST_OF_TAB || code === 32;

/** Takes in a part of a line, and goes on with `next`. */
export const take = (effects: Effects, [type, inside]: Part, next: State): State => code => {
  effects.enter(type);
  const end: State = code => {
    effects.exit(type);
    return next(code);
  };
  if (typeof inside !== "number") return inside.reduceRight((next, part) => take(effects, part, next), end)(code);
  let left = inside;
  const rest: State = code => {
    if (code !== REST_OF_TAB && left-- === 0) return end(code);
    effects.consume(code);
    return rest;
  };
  return rest(code);
};

/** Takes in the spaces before something, if there are any. `next` gets how many columns they are. */
export function takeSpaces(effects: Effects, next: (width: number) => State): State {
  let width = 0;
  const space: State = code => {
    if (isSpace(code)) {
      if (width++ === 0) effects.enter("linePrefix");
      effects.consume(code);
      return space;
    }
    if (width > 0) effects.exit("linePrefix");
    return next(width)(code);
  };
  return space;
}

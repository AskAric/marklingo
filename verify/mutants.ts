// Breaks a source file in one place at a time, to see whether the checks notice.

export type Mutant = { line: number; change: string; code: string };

const TOKEN = /\/\/.*|\/\*[^]*?\*\/|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`|\/(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n*[])(?:\\.|\[(?:\\.|[^\]\\])*\]|[^/\\\n[])*\/[a-z]*|[\w$]+|[!=]==|&&|\|\||\?\?|\?\.|=>|\.\.\.|[<>]=|\+\+|--|[+-]=|\s+|./g;
const SWAPS: Record<string, string[]> = {
  "===": ["!=="], "!==": ["==="], "&&": ["||"], "||": ["&&"], "??": ["&&"], "<": ["<="], ">": [">=", "<"], "<=": ["<"], ">=": [">"],
  "+": ["-"], "-": ["+"], "+=": ["-="], "true": ["false"], "false": ["true"], some: ["every"], every: ["some"], flatMap: ["map"], break: ["continue"], continue: ["break"],
};
const OPEN = "([{";
const CLOSE = ")]}";

/** `code` has to be free of types, as from `stripTypeScriptTypes`. */
export function mutants(code: string): Mutant[] {
  code = code.replace(TOKEN, text => (/^\/[/*]/.test(text) ? text.replace(/[^\n]/g, " ") : text));
  const out: Mutant[] = [];
  const tokens = [...code.matchAll(TOKEN)].map(match => ({ text: match[0], at: match.index })).filter(({ text }) => text.trim());
  /** `inside` is the whole text or pattern, if only one character of it changes. */
  const put = (from: number, to: number, by: string, inside = "") => {
    if (code.slice(from, to) === by) return;
    const cut = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 70);
    const what = cut(code.slice(from, to)) + (inside && ` in ${cut(inside)}`);
    out.push({ line: code.slice(0, from).split("\n").length, change: `${what}  →  ${cut(by) || "nothing"}`, code: code.slice(0, from) + by + code.slice(to) });
  };
  const partner = (i: number): number => {
    for (let depth = 0, j = i; j < tokens.length; j++) {
      if (OPEN.includes(tokens[j].text)) depth++;
      if (CLOSE.includes(tokens[j].text) && --depth === 0) return j;
    }
    return -1;
  };
  const end = (i: number) => tokens[i].at + tokens[i].text.length;

  // What an error says does not matter. `unknown` throws one.
  const silent = tokens.flatMap(({ text, at }, i) => ((text === "Error" || text === "unknown") && tokens[i + 1]?.text === "(" ? [[at, end(partner(i + 1))]] : []));

  for (const [i, { text, at }] of tokens.entries()) {
    if (silent.some(([from, to]) => at >= from && at < to)) continue;
    const after = tokens[i + 1]?.text;
    for (const other of Object.hasOwn(SWAPS, text) ? SWAPS[text] : []) put(at, at + text.length, other);
    if (/^\d+$/.test(text)) {
      // The next higher number, also from a negative one: after -1, which often stands for none, comes 0.
      const isNegative = tokens[i - 1]?.text === "-" && !/^(?!return$)[\w$]+$|^[)\]]$/.test(tokens[i - 2]?.text);
      if (isNegative) put(tokens[i - 1].at, at + text.length, String(1 - Number(text)));
      else put(at, at + text.length, String(Number(text) + 1));
    }
    if (/^["`]/.test(text)) {
      // The name of a property says which one of several it is.
      const from = tokens[i - 1]?.text === ":" && /^[{,]$/.test(tokens[i - 3]?.text) ? tokens[i - 2].at : at;
      for (const other of ['"~"', '""']) put(from, at + text.length, code.slice(from, at) + other);
      // One character less, for lists of characters.
      const body = text.slice(1, -1);
      if (body.length > 4 && !/[a-z]/i.test(body)) for (let k = 0; k < body.length; k++) if (body[k] !== "\\" && body[k - 1] !== "\\") put(at + 1 + k, at + 2 + k, "", text);
    }
    if (/^\/./.test(text)) for (let k = 1; k < text.length; k++) if (text[k] !== "/" || k < text.lastIndexOf("/")) put(at + k, at + k + 1, "", text);
    if (text === "!" ) put(at, at + 1, "");
    // Conditions that always or never hold.
    if ((text === "if" || text === "while") && after === "(") {
      const close = partner(i + 1);
      put(end(i + 1), tokens[close].at, "false");
      if (text === "if") put(end(i + 1), tokens[close].at, "true");
    }
    if (text === "?") {
      put(at, at + 1, "&& false ?");
      put(at, at + 1, "|| true ?");
    }
    // A call taken out of a chain.
    if (text === "." && tokens[i + 2]?.text === "(" && /^\w+$/.test(after)) put(at, end(partner(i + 2)), "");
    // Statements left out.
    if (/^[;{}]$/.test(text) && after && !/^(const|let|function|export|import|default|case|else|[})\]])$/.test(after)) {
      for (let j = i + 1, depth = 0; j < tokens.length && depth >= 0; j++) {
        if (OPEN.includes(tokens[j].text)) depth++;
        if (CLOSE.includes(tokens[j].text)) depth--;
        if (depth === 0 && tokens[j].text === ";") {
          put(tokens[i + 1].at, end(j), ";");
          break;
        }
      }
    }
    // Arguments, elements and properties left out.
    if (OPEN.includes(text)) {
      const close = partner(i);
      let from = end(i);
      for (let j = i + 1, depth = 0; j <= close; j++) {
        if (depth === 0 && (tokens[j].text === "," || j === close)) {
          if (code.slice(from, tokens[j].at).trim()) put(from, j === close ? tokens[j].at : end(j), "");
          from = end(j);
        } else if (OPEN.includes(tokens[j].text)) depth++;
        else if (CLOSE.includes(tokens[j].text)) depth--;
      }
    }
  }
  return [...new Map(out.map(mutant => [mutant.code, mutant])).values()];
}

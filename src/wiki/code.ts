import { languageOf } from "../util/languages.ts";

/** Languages Jira highlights. It shows any other name as Java. */
const LANGUAGES = new Set(
  ("abap actionscript ada arduino autoit c c++ clojure coffeescript csharp css cuda d dart delphi elixir erlang fortran foxpro go groovy " +
    "haskell haxe html java javascript json julia kotlin latex livescript lua mathematica matlab objective-c objective-j objectpascal ocaml octave perl " +
    "php powershell prolog puppet python qml r racket restructuredtext ruby rust sass scala scheme shell smalltalk sql standardml swift tcl " +
    "tex typescript vala vbnet verilog vhdl xml xquery").split(" "),
);

/** The delimiters for a block showing `code`, which must not contain its own closing one. */
export function writeCodeBlock(code: string, language = ""): string {
  code = outdent(code); // Jira would only take the indentation off the first line.
  const name = languageOf(language);
  if (LANGUAGES.has(name) && !code.includes("{code")) return `{code:${name}}\n${code}\n{code}`;
  // Neither can show the text that ends it.
  const macro = code.includes("{noformat") ? "code" : "noformat";
  return `{${macro}}\n${code}\n{${macro}}`;
}

/**
 * Code without the empty lines around it, and without the indentation all of its lines share.
 * The comparison has its own way to find them, so that a mistake here does not go unnoticed.
 */
function outdent(code: string): string {
  const all = code.trimEnd().split("\n");
  const lines = all.slice(all.findIndex(line => line.trim()));
  const [first] = lines;
  let shared = first.length - first.trimStart().length;
  for (const line of lines) {
    if (!line.trim()) continue;
    let same = 0;
    while (same < shared && line[same] === first[same]) same++;
    shared = same;
  }
  return lines.map(line => line.slice(shared)).join("\n");
}

// Checks the files that everything else relies on. Each has a test that knows from somewhere else what is right.
// 1. The files pass it as they are.
// 2. Broken in any single place, they do not. What survives is listed, to be looked at.
//   npm run verify                                 all of it
//   node verify/sensitivity.ts parse.ts            one file
//   node verify/sensitivity.ts part=2/6            the second of six parts, to share the work among six computers
//   node verify/sensitivity.ts parse.ts part=2/6   the same of one file
//   VERIFY_WORKERS=1 ...                           on one core, not on all of them
import { readFile } from "node:fs/promises";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { comparing, converting, parsing, resolving } from "./comparison.ts";
import { mutants } from "./mutants.ts";
import type { Mutant } from "./mutants.ts";
import { partOf } from "./part.ts";

/** A change that makes no difference, by the line it is in. */
type Harmless = [line: RegExp, change: RegExp, reason: string];
type AnyTest = { cases: (size: number) => Iterable<{ name: string }>; right: (module: never) => (one: never) => boolean };

/** `module` is what the test uses. The `files`, which are that one or what it imports, are broken one after the other. */
type Trusted = { test: AnyTest; module: string; files: string[]; harmless: Harmless[] };
const TRUSTED: Trusted[] = [
  {
    test: comparing,
    module: "src/validator/meaning.ts",
    files: ["src/validator/blocks.ts", "src/validator/compare.ts", "src/validator/of-gfm.ts", "src/validator/of-adf.ts", "src/gfm/html.ts", "src/util/languages.ts"],
    harmless: [
      // Names and values that both sides get, or that only have to be another one.
      [/^(export )?const (space|newLine) /, /^(text: )?"/, "The two only have to differ from each other."],
      [/^(export const (code|quote|listItem|cellOf) =|\["image",|return \["(table|p)",)/, /^"(code|quote|item|header|cell|image|table|p)",?  →/, "Both sides get the same name, and nothing else looks like it."],
      [/value: sharesLine\(/, /^"shared"/, "It only has to differ from the other one."],
      [/^export const listItem =/, /^"(done|open)?"/, "It only has to differ from the other ones."],
      [/^return \[\.\.\.image\(String\(/, /^unless: "imageLine"/, "Only the name on the side that is meant is read."],
      [/^return i === 0 \? parts/, /^\?  →  && false/, "Both sides get the same in front."],
      // What nothing reads.
      [/^import \{.* unknown\b/, /^unknown  →/, "It is there to throw, and so does a name that is not there."],
      [/^phrases\(\[node\], \[\], newline\)/, /^(\[\],|newline)  →/, "A comment or line break has no use for them, and all other HTML throws."],
      [/^return \["table", \{ unless/, /^(0  →  1|\?\?  →  &&)/, "Only a table from Jira has a short header row or an empty row. test/back.test.ts has both."],
      [/^return marks\.some\(isLink\) \? unknown\(node\)/, /^text: ""/, "An image is shown, not its text."],
      [/^(heading: \["level"\]|listItem: \["isDone"\]|return listItem\(ofAdf)/, /isDone/, "Only a task from Jira has it. test/back-check.test.ts breaks it."],
      [/^return run\.map\(/, /^text,  →/, "Only the marks of these are read."],
      [/^const known = \(name \?\? ""\)/, /^""  →  "~"/, "The comparison always has a name, if only an empty one."],
      // Conditions that change nothing.
      [/^return false;/, /^return false;  →  ;/, "Nothing is false, too."],
      [/^if \(Array\.isArray\(meant\)\)/, /^\.isArray\(shown\)  →/, "Blocks of the same kind have the same at the same place, so a list never meets anything else."],
      [/^if \(typeof shown !== "object"/, /./, "Only for the compiler, for the same reason."],
      [/^if \(known\.get\(marks\)/, /^(known\.get\(marks\)\?\.other !== other  →  true|\.get\(marks\)|marks|other,)/, "It only saves comparing the same marks again."],
      [/^while \(from < to/, /^<  →/, "After the last character comes none, which is no space."],
      [/^const bars = /, /^"title:"  →/, "Where these signs are taken out of links, titles are left out before."],
      [/^const width = rows/, /^0  →  1/, "No table that Markdown has is without cells."],
      [/^return lines\.slice/, /^\.join\("\\n"\)  →/, "A list of lines is the same exactly when the text of it is."],
    ],
  },
  {
    test: resolving,
    module: "src/gfm/resolve.ts",
    files: ["src/gfm/resolve.ts"],
    harmless: [
      [/^const \[, slash, name = ""\]/, /^""  →  "~"/, "No tag has this name either."],
      [/^const \[, slash, name = ""\]/, /^\$ in/, "In a line, every tag is a node of its own, so nothing comes after it."],
      [/^if \(list\.position && next\.position\)/, /^&&  →/, "Either every node of a tree has a place or none has."],
    ],
  },
  {
    test: parsing,
    module: "src/gfm/parse.ts",
    files: ["src/gfm/parse.ts", "src/gfm/emphasis.ts", "src/gfm/addresses.ts", "src/gfm/tasks.ts", "src/gfm/tables.ts", "src/gfm/take.ts"],
    harmless: [
      [/\.charCodeAt\(0\)/, /^0  →  nothing/, "Without a number, it is the first character, too."],
      [/^for \(const \[, token\] of blank\)/, /^(token\.type === "codeFlowValue"  →  true|"linePrefix"  →)/, "Nothing is made of blank lines after code, whatever they are called."],
      [/^this\.enter\(this\.stack\.some/, /^type: "text"/, "An image keeps the text of what is in it, and not what it is."],
      [/^const ofMicromark\b/, /^insideSpan: \{\},  →/, "It only saves doing the same twice."],
      [/^for \(const node of everything\(root\)\)/, /^("url"|for \()/, "This check leaves out these spaces, too. test/parse.test.ts has them."],
      [/^name: "htmlStart"/, /./, "It only must not be the name that is turned off."],
      [/^const withValues = /, /^"a"  →/, "Any sign does that a value can have."],
      [/^const ends = /, /^[![\\] in /, "It only saves time: micromark looks at the mark itself, too."],
      [/^const name = /, /^[\^\\[] in /, "It only saves time: no link and no footnote has such a name."],
      // addresses.ts
      [/^let \[bracket, at\]/, /^(undefined|0)/, "It is set before anything asks for it."],
      [/^if \(bracket && events\[at\]/, /^(if |bracket && .*  →  false)/, "It only saves time."],
      [/^at = events\.findLastIndex/, /^"address"  →/, "It only saves time."],
      [/^const \[scheme\] = /, /^8  →  9/, "None is longer than `https://`, which has 8 signs."],
      [/^const before = /, /^" "  →/, "Any sign does that can be before an address."],
      [/^return context\.sliceStream/, /^\.\.\.start/, "micromark only looks at the other two."],
      [/^const start = scheme/, /^0  →  1/, "With one `w` less there are as many parts."],
      [/^const first = /, /^32  →  33/, "No address starts with a space, and none with a `!`."],
      [/^const \[(domain|address)\] = /, /^\^ in/, "Nothing at all fits, too, so it never looks further than the start."],
      [/^const isLast = /, /^0  →  1/, "After the first piece comes a number, for a tab or a line end."],
      [/^const parts = /, /^0  →  1/, "The first sign is no `_`: that is refused before."],
      [/^const \[, address = ""\]/, /^(""  →  "~"|[ <]*in )/, "Neither is an address, and it saves time."],
      [/^return MAIL\.test/, /^"autolinkMarker"  →/, "Nothing asks for the name."],
      [/title: null/, /^title: null/, "Nothing asks for the title of an address."],
      [/^node\.children = /, /^(\.includes\("@"\)|"@"  →)/, "It only saves time."],
      [/^let \[next, before, after\]/, /./, "The first address sets them."],
      [/^if \(at !== next\)/, /^""  →  "~"/, "Only a `:`, a `.` and `xmpp:` matter in them."],
      [/^for \(const \[part\] of source\.slice/, /^(position|[-!/:@[{~] in )/, "It only saves time, a text starts after the backslash of its first sign, or a `\\1` stays as it is."],
      // tasks.ts
      [/^const LINE = /, /^[\^\\] in/, "A match that starts later is too short, and a `]` needs no backslash."],
      [/^export const DONE = /, /^\\ in/, "A `]` needs no backslash."],
      [/^const start = source\.lastIndexOf/, /^(-  →|1  →  2)/, "At this place is a `[`, and no line end."],
      [/^return \{ before: offset/, /^(<  →  <=|0  →  1)/, "The line ends after the `[`, so never that early."],
      // take.ts and tables.ts
      [/^export const isLineEnd = /, /^(<|-|-2)  →/, "Spaces and tabs are gone by then."],
      [/(ok|done|rest|next|end|text|\})\)?\(code\)+;$/, /^code  →  nothing/, "micromark does not use it."],
      [/^effects\.exit\(type\);/, /^type  →  nothing/, "micromark does not use it."],
      [/effects\.(enter|exit)\("(linePrefix|lineEnding|tableHead)"\)/, /^"\w+"  →/, "Nothing asks for the name."],
      [/^const TYPES\b/, /^"( |\\t)": "whitespace"  →/, "Nothing asks for the name."],
      [/^return lines\.has\(line\)/, /^"escapeMarker"  →/, "Nothing asks for the name."],
      [/^let (first|start) = /, /^(line: |offset: )?0,?  →/, "It is set before anything asks for it, or there is no such line."],
      [/^for \(let above/, /^<  →  <=/, "The first row of the table is one of these lines, too."],
      [/^\}, nok\);/, /^nok  →/, "A paragraph takes any text."],
      // emphasis.ts
      [/^resolveAll: /, /^(\.some\(isRun\)|\?)  →  (nothing|\|\| true)/, "It only saves time."],
      [/^const flanked = /, /^\.\.\.construct,  →/, "Only its name is left out, which nothing asks for."],
      [/^let left = /, /^\.\.\.run\.start,  →/, "What is before this piece of a line is a tab or line end, so a space, and so is nothing at all."],
      [/^let right = /, /^(<  →  <=|0  →  1)/, "A run is not empty, so it does not end before the first sign of a piece."],
      [/^while \(sign !== "~"/, /^"~"  →  ""/, "Only an escaped ~ can be before a run of ~, and the \\ of it is punctuation, too."],
      [/^if \(sign !== "~"\) right/, /^(sign !== "~"  →  true|"~"  →  "")/, "After a run of ~ there is no other ~."],
      [/^if \(sign !== "~"\) right/, /^\^ in/, "Only the first sign is used, and it stays unless it is a ~."],
      [/^const \[before = " ", after = " "\]/, /^(\.slice\((-2|0, 2)\)  →|-2  →  nothing|2  →)/, "Only the sign next to the run is used. The rest is cut off to save time."],
      [/^(if \(kind === "exit"|if \(!run \|\| event\[0\] === "exit"\))/, /^===  →  !==/, "Every run is entered and left, with nothing in between."],
      [/^const used = Math\.min\(/, /^2  →  nothing/, "micromark takes no more than two at a time either."],
    ],
  },
  {
    test: converting,
    module: "verify/conversion.ts",
    // Not approximated.ts, culprits.ts, repair.ts and the like: this check notices a wrong report, but not one that names too much or another reason. test/ has those.
    files: ["src/gfm/tree.ts", "src/converter/report.ts"],
    harmless: [
      [/^export const rootOf = /, /^type: "root"/, "Only for the compiler: what gets one only looks at its children."],
      [/^level *;$/, /^level *;  →  ;/, "Only for the compiler: the constructor sets it."],
    ],
  },
];

const ROOT = new URL("../", import.meta.url);
const WORKERS = Number(process.env.VERIFY_WORKERS) || availableParallelism();
/** So many seconds without an answer for one more input mean that there is no end. An answer takes less than a hundredth of one. */
const LIMIT = 10;

type Result = "passed" | "noticed" | "invalid" | "endless";
/** What a worker is started with. `skipped` has the names of inputs not to use, `steps` counts its answers. */
type Task = { module: string; file: string; skipped: Set<string>; steps: Int32Array };
type Job = { index: number; code: string };

async function main() {
  const args = process.argv.slice(2);
  const { part, parts } = partOf(args);
  const isMine = (i: number) => i % parts === part - 1;
  const name = args.find(arg => !/^part=\d+\/\d+$/.test(arg));
  if (name && !TRUSTED.some(({ files }) => files.some(file => file.endsWith(`/${name}`)))) throw new Error(`No file is called ${name}`);
  let ok = true;
  for (const trusted of TRUSTED) {
    const files = trusted.files.filter(file => !name || file.endsWith(`/${name}`));
    if (files.length === 0) continue;
    const wrong = await wrongAsItIs(trusted);
    const used = new Set<Harmless>();
    ok &&= wrong.size === 0;
    for (const file of files) ok = (await breaking(trusted, file, wrong, used, isMine)) && ok;
    if (files.length < trusted.files.length) continue;
    // A reason that is not needed any more could hide something else later.
    const unused = trusted.harmless.filter((one, i) => isMine(i) && !used.has(one));
    for (const [line, change] of unused) console.log(`✖ listed as harmless, but it is noticed or not there: ${line} ${change}`);
    ok &&= unused.length === 0;
  }
  process.exitCode = ok ? 0 : 1;
}

/** The names of the inputs that a module gets wrong that is not broken. */
async function wrongAsItIs({ test: { cases, right }, module }: Trusted): Promise<Set<string>> {
  const start = performance.now();
  const isRight = right((await import(new URL(module, ROOT).href)) as never);
  let count = 0;
  const wrong = new Set<string>();
  for (const one of cases(3)) {
    count++;
    if (!isRight(one as never)) wrong.add(one.name);
  }
  console.log(`${wrong.size ? "✖" : "✔"} ${module}: ${count.toLocaleString("en")} cases, ${wrong.size.toLocaleString("en")} inputs with a wrong answer (${secondsSince(start)} s)`);
  for (const name of [...wrong].sort((a, b) => a.length - b.length).slice(0, 20)) console.log(`    ${name}`);
  return wrong;
}

/** Whether every broken version of a file is noticed. `used` gets the reasons for those that need not be. `isMine` says what is in this part. */
async function breaking({ module, harmless }: Trusted, file: string, skipped: Set<string>, used: Set<Harmless>, isMine: (i: number) => boolean): Promise<boolean> {
  const start = performance.now();
  const code = stripTypeScriptTypes(await readFile(new URL(file, ROOT), "utf8"));
  const lines = code.split("\n").map(line => line.trim());
  const reasons = ({ line, change }: Mutant) => harmless.filter(([where, what]) => where.test(lines[line - 1]) && what.test(change));
  // A version with a reason is in the part that has the reason, so that part knows if the reason is still needed.
  const all = mutants(code).filter((mutant, i) => {
    const known = reasons(mutant);
    return known.length ? known.some(one => isMine(harmless.indexOf(one))) : isMine(i);
  });
  // The first one is not broken: if it is "noticed", the answers for the others mean nothing.
  const [whole, ...results] = await tryAll(module, file, skipped, [code, ...all.map(({ code }) => code)]);
  if (whole !== "passed") throw new Error(`${file} does not pass its test when it is loaded like the broken ones, so breaking it shows nothing`);
  const those = (result: Result) => all.filter((_, i) => results[i] === result);
  const missed = those("passed").filter(mutant => {
    const known = reasons(mutant);
    for (const one of known) used.add(one);
    return known.length === 0;
  });
  const endless = those("endless");
  const invalid = those("invalid").length;
  console.log(`${missed.length ? "✖" : "✔"} ${file}: ${all.length - invalid} broken versions, ${those("noticed").length} noticed, ${endless.length} never ended, ${those("passed").length - missed.length} make no difference, ${missed.length} not noticed, ${invalid} more do not even load (${secondsSince(start)} s)`);
  const list = (what: string, some: Mutant[]) => {
    for (const { line, change } of some) console.log(`    ${what}: ${change}      in ${line}: ${lines[line - 1].slice(0, 100)}`);
  };
  list("not noticed", missed);
  list("never ended", endless);
  return missed.length === 0;
}

const secondsSince = (start: number) => Math.round((performance.now() - start) / 1000);

/** Tries versions of a file, on several cores. */
async function tryAll(module: string, file: string, skipped: Set<string>, versions: string[]): Promise<Result[]> {
  const results: Result[] = [];
  const jobs = versions.entries();
  const lane = async () => {
    // Only the end of its worker stops a version that never ends. Then another worker goes on.
    while (!(await serve({ module, file, skipped, steps: new Int32Array(new SharedArrayBuffer(4)) }, jobs, results)));
  };
  await Promise.all(Array.from({ length: Math.min(WORKERS, versions.length) }, lane));
  return results;
}

/** Has one worker do the jobs. Says whether there are no more. */
function serve(task: Task, jobs: Iterator<[number, string]>, results: Result[]): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { workerData: task });
    let current: number | undefined;
    let seen = 0;
    let quiet = 0;
    const end = async (done: boolean) => {
      clearInterval(timer);
      await worker.terminate();
      resolve(done);
    };
    const isEndless = () => {
      results[current!] = "endless";
      void end(false);
    };
    // Counts its own steps and does not look at the clock: a computer that slept is no version that never ends.
    const timer = setInterval(() => {
      quiet = current === undefined || seen !== task.steps[0] ? 0 : quiet + 1;
      seen = task.steps[0];
      if (quiet === LIMIT) isEndless();
    }, 1000);
    worker.on("message", (result: Result | "ready") => {
      if (result !== "ready") results[current!] = result;
      const { done, value } = jobs.next();
      if (done) return void end(true);
      current = value[0];
      quiet = 0;
      worker.postMessage({ index: value[0], code: value[1] } satisfies Job);
    });
    worker.on("error", error => {
      // One that never ends can also use up the memory.
      if (current !== undefined && (error as NodeJS.ErrnoException).code === "ERR_WORKER_OUT_OF_MEMORY") return isEndless();
      clearInterval(timer);
      reject(error);
    });
  });
}

function work({ module, file, skipped, steps }: Task) {
  const { cases, right } = TRUSTED.find(one => one.module === module)!.test;
  const [loaded, broken, src] = [module, file, "src/"].map(path => new URL(path, ROOT).href);
  let job: Job;
  registerHooks({
    // Everything in src/ that a version is loaded with gets its number. So all of it is new, and uses that version.
    resolve(specifier, context, next) {
      const found = next(specifier, context);
      const version = /\?version=\d+$/.exec(context.parentURL ?? "")?.[0];
      return version && found.url.startsWith(src) ? { ...found, url: found.url + version } : found;
    },
    load(url, context, next) {
      return url.startsWith(`${broken}?version=`) ? { format: "module", source: job.code, shortCircuit: true } : next(url, context);
    },
  });
  const inOrder = [...cases(2)].filter(one => !skipped.has(one.name));
  // Inputs next to each other notice the same. So a few from everywhere come first, and most versions fail at once.
  const all = [...inOrder.filter((_, i) => i % 100 === 0), ...inOrder.filter((_, i) => i % 100 !== 0)];
  const tryOne = async (): Promise<Result> => {
    let isRight: (one: never) => boolean;
    try {
      isRight = right((await import(`${loaded}?version=${job.index}`)) as never);
    } catch {
      return "invalid";
    }
    const at = all.findIndex(one => {
      steps[0]++;
      return !isRight(one as never);
    });
    // What noticed this one will notice others too.
    if (at > 100) all.unshift(...all.splice(at, 1));
    return at < 0 ? "passed" : "noticed";
  };
  parentPort!.on("message", async (next: Job) => {
    job = next;
    parentPort!.postMessage(await tryOne());
  });
  parentPort!.postMessage("ready");
}

if (isMainThread) await main();
else work(workerData as Task);

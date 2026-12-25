// Runs every check for every input of its domain, on several cores, and lists what is wrong.
// After that it lists what was noted, such as everything that was reported, with the shortest inputs for it.
//   node verify/run.ts                a few minutes
//   node verify/run.ts full           larger domains as well, much longer
//   node verify/run.ts full part=2/4  every fourth input, to share the work among four computers
//   node verify/run.ts "two blocks"   only the checks with this in their name
// VERIFY_WORKERS says on how many cores.
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { BACK } from "./back.ts";
import type { Check } from "./check.ts";
import { CIRCLE } from "./circle.ts";
import { CONVERTING } from "./conversion.ts";
import { READING } from "./reference.ts";

const CHECKS: Check[] = [...READING, ...CONVERTING, ...BACK, ...CIRCLE];

type Notes = Map<string, { count: number; examples: string[] }>;
type Report = { checked: number; noted: number; violations: number; examples: string[]; notes: Notes };
/** Which inputs a worker takes: every `step`th one, from `first` on. */
type Share = { first: number; step: number };
type Job = { checks: number[]; share: Share };
type Message = { index: number; size: number; report: Report };

const EXAMPLES = 4;
const shortest = (examples: string[]) => [...new Set(examples)].sort((a, b) => a.length - b.length).slice(0, EXAMPLES);

function addNote(notes: Notes, what: string, count: number, examples: string[]) {
  const known = notes.get(what) ?? { count: 0, examples: [] };
  notes.set(what, { count: known.count + count, examples: shortest([...known.examples, ...examples]) });
}

/** Runs checks that have the same domain, each input through all of them. */
function run(checks: Check[], { first, step }: Share): { size: number; report: Report }[] {
  const reports = checks.map((): Report => ({ checked: 0, noted: 0, violations: 0, examples: [], notes: new Map() }));
  const { size, at } = checks[0].domain();
  for (let index = first; index < size; index += step) {
    const input = at(index);
    for (const [i, { wrong }] of checks.entries()) runOne(wrong, input, reports[i]);
  }
  return reports.map(report => ({ size, report }));
}

function runOne(wrong: Check["wrong"], input: string, report: Report) {
  let noted = false;
  let found: string | undefined;
  try {
    found = wrong(input, (what, example) => {
      noted = true;
      addNote(report.notes, what, 1, [example]);
    });
  } catch (error) {
    found = `threw ${String(error).slice(0, 200)}`;
  }
  report.checked++;
  if (noted) report.noted++;
  if (found === undefined) return;
  report.violations++;
  report.examples = shortest([...report.examples, `${JSON.stringify(input)}: ${found}`]);
}

/** What to check, from the command line. */
function wanted(args: string[]): { checks: number[]; part: number; parts: number } {
  const full = args.includes("full");
  const share = args.map(arg => /^part=(\d+)\/(\d+)$/.exec(arg)).find(Boolean);
  const [part, parts] = share ? [Number(share[1]), Number(share[2])] : [1, 1];
  if (part < 1 || part > parts) throw new Error(`There is no part ${part} of ${parts}`);
  const names = args.filter(arg => arg !== "full" && !arg.startsWith("part="));
  const checks = CHECKS.flatMap(({ name, full: large }, i) => ((!large || full) && (names.length === 0 || names.some(part => name.includes(part))) ? [i] : []));
  if (checks.length === 0) throw new Error(`No check is called ${names.join(" or ")}`);
  return { checks, part, parts };
}

async function main() {
  const { checks, part, parts } = wanted(process.argv.slice(2));
  const workers = Number(process.env.VERIFY_WORKERS) || availableParallelism();
  const messages = new Map<number, Message[]>(checks.map(i => [i, []]));
  await Promise.all(Array.from({ length: workers }, (_, i) => new Promise<void>((resolve, reject) => {
    const job: Job = { checks, share: { first: part - 1 + parts * i, step: parts * workers } };
    const worker = new Worker(new URL(import.meta.url), { workerData: job });
    worker.on("message", (message: Message) => {
      const all = messages.get(message.index)!;
      if (all.push(message) === workers) summarize(CHECKS[message.index].name, all.map(({ report }) => report));
    });
    worker.on("error", reject);
    worker.on("exit", code => (code === 0 ? resolve() : reject(new Error(`A worker stopped with code ${code}`))));
  })));

  // An input nobody looked at must not pass for one that is right.
  for (const [index, all] of messages) {
    const size = all[0]?.size ?? 0;
    const expected = Math.ceil(Math.max(0, size - (part - 1)) / parts); // A small check may have nothing for this part.
    const checked = all.reduce((sum, { report }) => sum + report.checked, 0);
    if (all.length !== workers || checked !== expected || size === 0) throw new Error(`${CHECKS[index].name}: ${checked} inputs checked instead of ${expected}`);
  }
  const reports = [...messages.values()].flat().map(({ report }) => report);
  listNotes(reports);
  const total = (key: "checked" | "violations") => reports.reduce((sum, report) => sum + report[key], 0);
  console.log(`\n${total("checked").toLocaleString("en")} checked, ${total("violations").toLocaleString("en")} violations`);
  process.exitCode = total("violations") > 0 ? 1 : 0;
}

function summarize(name: string, reports: Report[]) {
  const sum = (key: "checked" | "noted" | "violations") => reports.reduce((sum, report) => sum + report[key], 0);
  const violations = sum("violations");
  console.log(`${violations > 0 ? "✖" : "✔"} ${name}: ${sum("checked").toLocaleString("en")} checked, ${sum("noted").toLocaleString("en")} noted${violations > 0 ? `, ${violations.toLocaleString("en")} VIOLATIONS` : ""}`);
  for (const example of shortest(reports.flatMap(report => report.examples))) console.log(`    ${example.slice(0, 400)}`);
}

function listNotes(reports: Report[]) {
  const notes: Notes = new Map();
  for (const [what, { count, examples }] of reports.flatMap(report => [...report.notes])) addNote(notes, what, count, examples);
  if (notes.size > 0) console.log("\nNoted:");
  for (const [what, { count, examples }] of [...notes].sort((a, b) => b[1].count - a[1].count)) console.log(`  ${what} (${count.toLocaleString("en")})\n      ${examples.join("   ")}`);
}

if (isMainThread) await main();
else {
  const { checks, share } = workerData as Job;
  for (const same of Map.groupBy(checks, index => CHECKS[index].domain).values()) {
    for (const [i, result] of run(same.map(index => CHECKS[index]), share).entries()) parentPort!.postMessage({ index: same[i], ...result } satisfies Message);
  }
}

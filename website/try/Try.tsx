// The library itself, from src/, so the page always does what this version does.
import { memo, useDeferredValue, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { adfToMarkdown, markdownToAdf, markdownToWiki, wikiToAdf, wikiToMarkdown } from "../../src/index.ts";
import type { AdfDocument, Difference, Warning } from "../../src/index.ts";
import { InJira } from "./InJira.tsx";
import { OnGitHub } from "./OnGitHub.tsx";
import { Guard } from "./parts.tsx";
import "./try.css";

type Format = "markdown" | "wiki" | "adf";
type Jira = Exclude<Format, "markdown">;
type Result = { output: string; warnings: (Warning | Difference)[] } | { error: string };

const NAMES: Record<Format, string> = { markdown: "Markdown", wiki: "Wiki markup", adf: "ADF" };
const json = (value: unknown) => JSON.stringify(value, null, 2);

/** The first one is there at the start. */
const EXAMPLES: Record<string, Record<Format, string>> = {
  Runbook: {
    markdown: "# Upgrade the database\n\nRestart `api` **after** the backup. See [the guide](https://example.com/guide).\n\n1. Stop the writes\n2. Take a backup\n\n- [x] Tell the team\n\n> ## Rollback\n> Start the old version again.\n",
    wiki: "h1. Upgrade the database\n\nRestart {{api}} *after* the backup. {color:red}Do not skip it.{color}\n\n# Stop the writes\n# Take a backup\n\n{panel:title=Rollback}\nStart the old version again.\n{panel}\n",
    adf: json({
      version: 1,
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Upgrade the database" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "Restart it " },
            { type: "text", text: "after", marks: [{ type: "strong" }] },
            { type: "text", text: " the backup. " },
            { type: "text", text: "Do not skip it.", marks: [{ type: "textColor", attrs: { color: "#ff0000" } }] },
          ],
        },
      ],
    }),
  },
  Table: example(
    "| Node | CPU | State |\n| --- | --: | --- |\n| `db-1` | 92% | **hot** |\n| `db-2` | 41% | ok |\n",
    "||Node||CPU||State||\n|{{db-1}}|92%|*hot*|\n|{{db-2}}|41%|{color:green}ok{color}|\n",
  ),
  Lists: example(
    "- Check the disks\n  - `df -h`\n  - Look at the *slow* ones\n- Check the network\n  1. Ping the gateway\n  2. ~~Restart it~~ Ask first\n",
    "* Check the disks\n** {{df -h}}\n** Look at the _slow_ ones\n* Check the network\n*# Ping the gateway\n*# -Restart it- Ask first\n",
  ),
  Code: example(
    "Find the slow queries:\n\n```sql\nSELECT query, time\nFROM slow_log\nWHERE time > 1;\n```\n",
    "Find the slow queries:\n\n{code:sql}\nSELECT query, time\nFROM slow_log\nWHERE time > 1;\n{code}\n",
  ),
};
function example(markdown: string, wiki: string): Record<Format, string> {
  return { markdown, wiki, adf: json(markdownToAdf(markdown).adf) };
}

/** Throws if it is not even close to ADF. */
function parsed(text: string): AdfDocument {
  const value = JSON.parse(text);
  if (value.type !== "doc" || !Array.isArray(value.content)) throw new Error("No ADF");
  return value;
}

function convert(text: string, from: Format, jira: Jira): Result {
  if (!text.trim()) return { output: "", warnings: [] };
  if (from === "wiki") {
    const { markdown, warnings } = wikiToMarkdown(text);
    return { output: markdown, warnings };
  }
  if (from === "adf") {
    try {
      const { markdown, warnings } = adfToMarkdown(parsed(text));
      return { output: markdown, warnings };
    } catch {
      return { error: 'This is not ADF. It has to be JSON with "type": "doc" and a list of blocks as "content".' };
    }
  }
  if (jira === "wiki") {
    const { wiki, warnings } = markdownToWiki(text);
    return { output: wiki, warnings };
  }
  const { adf, warnings } = markdownToAdf(text);
  return { output: json(adf), warnings };
}

/** What the reader of a text sees. It is drawn anew only for another text. */
const Drawing = memo(function Drawing({ text, format }: { text: string; format: Format }) {
  if (!text.trim()) return null;
  if (format === "markdown") return <OnGitHub markdown={text} />;
  return <InJira content={(format === "wiki" ? wikiToAdf(text).adf : parsed(text)).content} />;
});

/** A text as a comment on GitHub or in Jira. */
function Comment({ text, format }: { text: string; format: Format }) {
  const place = format === "markdown" ? "GitHub" : "Jira";
  const name = `The comment ${format === "markdown" ? "on" : "in"} ${place}`;
  return (
    <section className={`mk-comment mk-on-${place.toLowerCase()}`} aria-label={name}>
      <h2>{name}</h2>
      <article>
        <p className="mk-author" aria-hidden="true"><i>Y</i><b>You</b>{format === "markdown" ? " commented now" : " just now"}</p>
        <div className={`mk-page mk-${place.toLowerCase()}`}>
          <Guard text={text}><Drawing text={text} format={format} /></Guard>
        </div>
      </article>
    </section>
  );
}

/** From this line to that one, counted from 1. */
type Mark = { from: number; to: number; kind: Warning["kind"] };
const marksOf = (warnings: (Warning | Difference)[]): Mark[] =>
  warnings.flatMap(warning => ("line" in warning ? [{ from: warning.line, to: warning.line + warning.source.split("\n").length - 1, kind: warning.kind }] : []));

/** The text once more, behind the field. It makes the field as high as the text, and shows which lines have a warning. */
function Behind({ text, marks }: { text: string; marks: Mark[] }) {
  const parts: { kind?: Mark["kind"]; lines: string[] }[] = [];
  for (const [i, line] of text.split("\n").entries()) {
    const kind = marks.find(({ from, to }) => from <= i + 1 && i + 1 <= to)?.kind;
    const last = parts.at(-1);
    if (last && last.kind === kind) last.lines.push(line);
    else parts.push({ kind, lines: [line] });
  }
  // An empty last line has no height without something in it.
  return <div className="mk-behind" aria-hidden="true">{parts.map(({ kind, lines }, i) => <div key={i} className={kind && `mk-${kind}`}>{lines.join("\n")}{"\u200b"}</div>)}</div>;
}

function Field({ id, label, text, marks = [], onChange }: { id: string; label: string; text: string; marks?: Mark[]; onChange?: (text: string) => void }) {
  return (
    <div className={onChange ? "mk-field" : "mk-field mk-made"}>
      <Behind text={text} marks={marks} />
      <textarea id={id} aria-label={label} value={text} readOnly={!onChange} onChange={event => onChange?.(event.target.value)} spellCheck={false} autoCapitalize="off" autoCorrect="off" />
    </div>
  );
}

function Copy({ text }: { text: string }) {
  const [copied, setCopied] = useState<string>();
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
    } catch {
      // The browser does not allow it. Then the text is selected, ready to be copied by hand.
      document.querySelector<HTMLTextAreaElement>("#mk-output")?.select();
    }
  };
  return <button type="button" disabled={!text} onClick={copy}>{text && copied === text ? "Copied" : "Copy"}</button>;
}

/** Selects a line of the input, so that it is easy to find. */
function goTo(line: number) {
  const input = document.querySelector<HTMLTextAreaElement>("#mk-input");
  if (!input) return;
  const lines = input.value.split("\n");
  const start = lines.slice(0, line - 1).reduce((sum, { length }) => sum + length + 1, 0);
  input.focus();
  input.setSelectionRange(start, start + (lines[line - 1] ?? "").length);
}

function Differences({ warnings, toJira }: { warnings: (Warning | Difference)[]; toJira: boolean }) {
  const count = warnings.length;
  if (count === 0) return <p className="mk-same">{toJira ? "No differences. Jira shows what the Markdown means." : "No differences. The Markdown has all of it."}</p>;
  return (
    <>
      <h2>{count === 1 ? "1 difference" : `${count} differences`}</h2>
      <ul>
        {warnings.map((warning, index) => (
          <li key={index}>
            <span className={`mk-kind mk-${warning.kind}`}>{warning.kind}</span>
            <p>{warning.reason}{"line" in warning && <button type="button" onClick={() => goTo(warning.line)}>Line {warning.line}</button>}</p>
            {warning.source && <pre>{warning.source}</pre>}
          </li>
        ))}
      </ul>
    </>
  );
}

export function Try() {
  const [toJira, setToJira] = useState(true);
  const [jira, setJira] = useState<Jira>("wiki");
  // A text that somebody typed stays when they look at another format.
  const [texts, setTexts] = useState(EXAMPLES.Runbook);

  const from: Format = toJira ? "markdown" : jira;
  const to: Format = toJira ? jira : "markdown";
  const text = texts[from];
  const setText = (text: string) => setTexts({ ...texts, [from]: text });

  // A long text takes a moment. The letters that somebody types are there at once.
  const latest = useMemo(() => ({ text, from, jira }), [text, from, jira]);
  const shown = useDeferredValue(latest);
  const result = useMemo(() => convert(shown.text, shown.from, shown.jira), [shown]);
  const { output, warnings } = "error" in result ? { output: "", warnings: [] } : result;
  const marks = useMemo(() => marksOf(warnings), [warnings]);

  const name = (format: Format): ReactNode => format === "markdown" ? <strong>Markdown</strong> : (
    <fieldset className="mk-formats">
      <legend>Jira</legend>
      {(["wiki", "adf"] as const).map(option => (
        <label key={option}>
          <input type="radio" name="mk-jira" checked={option === jira} onChange={() => setJira(option)} />
          <span>{NAMES[option]} <small>{option === "wiki" ? "v2" : "v3"}</small></span>
        </label>
      ))}
    </fieldset>
  );

  return (
    <div className="mk-try rp-not-doc">
      <p className="mk-examples">
        <span>Examples</span>
        {Object.entries(EXAMPLES).map(([name, texts]) => <button key={name} type="button" aria-pressed={text === texts[from]} onClick={() => setText(texts[from])}>{name}</button>)}
      </p>

      <div className="mk-bench">
        <section>
          <header>
            {name(from)}
            <button type="button" disabled={!text} onClick={() => setText("")}>Clear</button>
          </header>
          <Field id="mk-input" label={`${NAMES[from]} to convert`} text={text} marks={marks} onChange={setText} />
        </section>
        <section>
          <button type="button" className="mk-swap" aria-label={toJira ? "Convert Jira to Markdown" : "Convert Markdown to Jira"} title={toJira ? "Convert Jira to Markdown" : "Convert Markdown to Jira"} onClick={() => setToJira(!toJira)}>
            <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 6.500h13M13 3.500l3 3-3 3M17 13.500H4M7 10.500l-3 3 3 3" /></svg>
          </button>
          <header>
            {name(to)}
            <Copy text={output} />
          </header>
          <Field id="mk-output" label={`${NAMES[to]}, converted`} text={output} />
        </section>
        <Comment text={shown.text} format={shown.from} />
        <Comment text={output} format={shown.from === "markdown" ? shown.jira : "markdown"} />
        <section className="mk-differences" aria-live="polite">
          {"error" in result ? <p className="mk-error">{result.error}</p> : shown.text.trim() ? <Differences warnings={warnings} toJira={shown.from === "markdown"} /> : <p>Type something, or choose an example.</p>}
        </section>
      </div>

      <p className="mk-note">This page draws the comments itself, so GitHub and Jira use slightly other fonts and spacing. An image in your text is loaded from its own address.</p>
    </div>
  );
}

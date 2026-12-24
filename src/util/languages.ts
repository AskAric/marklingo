/** Other names for a language of code, with the one Jira knows. */
const ALIASES = new Map(Object.entries({
  bash: "shell", sh: "shell", zsh: "shell", console: "shell", py: "python", js: "javascript", jsx: "javascript", mjs: "javascript",
  ts: "typescript", tsx: "typescript", golang: "go", rb: "ruby", rs: "rust", kt: "kotlin", cpp: "c++", "c#": "csharp", cs: "csharp",
  objc: "objective-c", ps1: "powershell", mysql: "sql", jsonc: "json", json5: "json", htm: "html", svg: "xml", scss: "sass",
  text: "", txt: "", plain: "", plaintext: "", none: "",
}));

/** The one name of a language, however it is written. Empty for plain text. */
export function languageOf(name: string | null | undefined): string {
  const known = (name ?? "").toLowerCase();
  return ALIASES.get(known) ?? known;
}

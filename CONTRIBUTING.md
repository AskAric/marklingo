# Contributing

After a change, run `npm run typecheck` and `npm test`.

| Command | What it does |
| --- | --- |
| `npm test` | Runs the tests. Takes seconds. |
| `npm run typecheck` | Checks the types. |
| `npm run verify` | Tries every input up to a size, and long ones by chance: about 2.4 million. Slow. Needs git, cmake and a C compiler. |
| `npm run verify:chance` | Tries 9 million more long inputs by chance. A new version of marklingo gets new ones. Slow. |
| `npm run verify -- full` | All of that and larger sizes, about 50 million inputs. Takes hours. |

What reads Markdown has an exact version in `package.json`. After a change of that version, run `npm run verify`.

The website is made from `docs/`. To see it, run `npm install` here and in `website/`, then `npm run dev` in
`website/`. Its page "Try it online" is in `website/try/`, and runs the library in the browser.

Start reading at `src/converter/convert.ts`, which has the steps of a conversion.

| Folder | What it does |
| --- | --- |
| `src/converter/` | Converts, and reports what is different |
| `src/validator/` | Finds out if a result is right |
| `src/gfm/`, `src/wiki/`, `src/adf/` | Read and write the three formats |
| `verify/` | The slow checks |

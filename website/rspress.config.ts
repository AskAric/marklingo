// The website. All that it says is Markdown in docs/, and docs/_meta.json is its menu. Here are the look, and the page
// to try the library, try/, which runs it in the browser. It is made from ../src/, so the library needs its npm install, too.
// .github/workflows/website.yml puts it on GitHub Pages, and sets the variables.
// It is a project of its own, so that nothing it needs gets near the library.
import { fileURLToPath } from "node:url";
import { defineConfig } from "@rspress/core";

const { SITE_ORIGIN, SITE_BASE = "", GITHUB_REPOSITORY } = process.env;

export default defineConfig({
  root: "../docs",
  // sitemap.xml has to have whole addresses.
  siteOrigin: SITE_ORIGIN,
  base: `${SITE_BASE}/`,
  title: "marklingo",
  // docs/public/ has these files already, and says more in them than Rspress would.
  llms: false,
  markdown: { link: { checkDeadLinks: { excludes: ["/llms.txt", "/llms-full.txt"] } } },
  // It would keep the address of an earlier build. Without it, a build takes a second.
  builderConfig: { performance: { buildCache: false } },
  plugins: [{ name: "try", addPages: () => [{ routePath: "/try", filepath: fileURLToPath(new URL("try/index.mdx", import.meta.url)) }] }],
  themeConfig: {
    socialLinks: GITHUB_REPOSITORY ? [{ icon: "github", mode: "link", content: `https://github.com/${GITHUB_REPOSITORY}` }] : [],
  },
});

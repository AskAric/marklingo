// The website. All that it says is Markdown in docs/, and docs/_meta.json is its menu. There is only the look here.
// .github/workflows/website.yml puts it on GitHub Pages, and sets the variables.
// It is a project of its own, so that nothing it needs gets near the library.
import { defineConfig } from "@rspress/core";

const { SITE_BASE = "", GITHUB_REPOSITORY } = process.env;

export default defineConfig({
  root: "../docs",
  base: `${SITE_BASE}/`,
  title: "marklingo",
  // docs/public/ has these files already, and says more in them than Rspress would.
  llms: false,
  markdown: { link: { checkDeadLinks: { excludes: ["/llms.txt", "/llms-full.txt"] } } },
  // It would keep the address of an earlier build. Without it, a build takes a second.
  builderConfig: { performance: { buildCache: false } },
  themeConfig: {
    socialLinks: GITHUB_REPOSITORY ? [{ icon: "github", mode: "link", content: `https://github.com/${GITHUB_REPOSITORY}` }] : [],
  },
});

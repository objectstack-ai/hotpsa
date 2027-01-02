# hotpsa.com

The home page and the documentation of HotPSA. Next.js and Fumadocs build it into plain files in `out/`; no server code runs. It follows the website of
[HotERP](https://github.com/objectstack-ai/hoterp/tree/main/apps/site). The product owner asked for it on 2027-01-02 and named the address: 「域名是 hotpsa.com」.

```bash
cd apps/site
pnpm install
pnpm dev                   # http://localhost:4003
pnpm build && pnpm check   # what CI runs: builds the site, then follows every link
pnpm preview               # http://localhost:4104, the built files as Cloudflare serves them
```

It is a project of its own, with its own lockfile. HotPSA is installed and built without it.

**Write a text where it belongs.** `scripts/collect.mjs` takes the manual from [`docs/manual/`](../../docs/manual), *What HotPSA Does* from
[`docs/what-it-does.md`](../../docs/what-it-does.md), *Try the Demo Company* from the section *Try it* of the [README](../../README.md), and the versions on the home page from the [roadmap](../../docs/ROADMAP.md). Only the home page (`app/page.tsx`) and the pages
in `content/` are written here. The build stops when one of those files no longer has the shape it reads. A new page is added to the menu in `collect.mjs`.

**The manual is plain Markdown,** so that the app can show it too: a title, one line that says what the page is for, then the text.

**The site says only what was seen in the running app.** What is being built stands in the roadmap part of the home page and nowhere else. The pictures in
`public/images/` are of the demo company of `pnpm dev`, with the currency set to USD; `own-field.png` is of an installation. The numbers in
`components/week.tsx` are what the app showed on 2027-01-02. When a screen changes, take its picture again. No other product is named.

It is in English only, like the manual and the marketplace page.

## Publishing

The product owner approved the publication of the site on 2027-01-02, before the first release: 「随时公开」. It came after the product owner had seen the pictures of it. So it says on every page of
the documentation which day it describes, and under the headline what the margin leaves out. Both go when the first release has *earned* and the forecast.

*Publish the website*
(`.github/workflows/publish-website.yml`) builds `main`, checks it and uploads it to Cloudflare. It runs only when somebody starts it.

It reads `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`, a token made from the template *Edit Cloudflare Workers* and limited to this one account and to
hotpsa.com. Create the environment with its branch rule before the secrets: GitHub makes one without any rule when a
run names one that is missing. Both secrets belong to the environment `website` of the repository (Settings, Environments), whose *Deployment branches* allow `main` alone. ⛔ Not to the secrets of
the repository: a workflow on any branch can read those.

The documentation describes `main`. Once a version is released it has to describe that version instead, as hoterp.ai does with the tag of the release; that is not built yet.

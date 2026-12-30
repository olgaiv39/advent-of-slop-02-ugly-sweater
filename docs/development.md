# Development

**CI profile** Interactive

Use Node from `.nvmrc` and pnpm from `package.json` (pnpm@11.5.2). Install dependencies with `pnpm install --frozen-lockfile`. Use `pnpm dev` for local work and `pnpm build` for the production bundle. The build already includes the TypeScript check.

## Checks

- Run `pnpm test` for the dependency-free model and state tests. The pinned Node runtime strips the project's erasable TypeScript syntax.
- The model tests and production build run through CI. The browser journey uses isolated drafts and historical share fixtures.

Life uses a 48 × 48 byte board with two active buffers and checkpoints every 16 generations. The 0–512 range gives 33 fixed checkpoint slots, including the initial board. The 35 board buffers occupy 80,640 bytes plus a shared 192-byte neighbor index. Warm reverse seeks replay at most 15 generations after those checkpoints have been filled. Cold replay still scales with grid area and generation count. Long requests yield to a browser task between slices targeting 4 ms and are invalidated when superseded. The preview publishes a completed chart and its displayed generation together.

The local draft remains V1 JSON at `knit-happens-design-v1`. A passive restore never writes. Shared and imported designs need explicit adoption. Saves compare the previously observed bytes with the current value and listen for storage events. This catches observed updates and deletions. The browser's storage interface cannot make the final compare and write atomic across tabs. An edit that encounters unavailable storage remains open with a retry or adoption action. Exported JSON and design links remain available independently of local storage.

CI validates the compiled HTML, repository-relative entry assets, Advent badge and social preview. Browser checks use Playwright 1.58.2 and the hosted Ubuntu Chrome build (the runner version is logged) at the GitHub Pages repository subpath. Browser checks cover 1440 × 900 and 390 × 844.


To run the smoke test locally, install `playwright@1.58.2` with npm in a temporary directory, run its `playwright install chromium`, and set `NODE_PATH` to that directory’s `node_modules`. Build the site, copy `dist` into a directory named `advent-of-slop-02-ugly-sweater` under the HTTP server root, and run `node scripts/ci-browser.cjs http://127.0.0.1:4173/advent-of-slop-02-ugly-sweater/`. Set `VITE_SITE_URL` to the canonical Pages URL when building for release.

## Review and release

Open a pull request targeting main. Initial topic-branch pushes run the build and model checks. Full browser checks run on pull requests, manual CI, deployment builds and reruns of topic-branch CI. CI evidence is attached to the workflow run. Use the manual CI audit input when reviewing pnpm advisories.

The owner merges after review. Publish runs the shared validation, uploads the tested artifact and deploys from main. The dependent verification job checks the expected release SHA and critical asset hashes after a bounded propagation period. If live verification fails after deployment succeeded, inspect the Pages URL and release marker in the verification log before retrying Publish. Checkout and validation use read-only permissions. The production URL is [Knit Happens](https://olgaiv39.github.io/advent-of-slop-02-ugly-sweater/).

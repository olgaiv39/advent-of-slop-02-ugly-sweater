# Knit Happens

Day 2 of Advent of AI Slop · Ugly Sweater

## Project files

- `src/patterns.ts` defines the six pattern generators and design data.
- `src/garment.ts` renders the sweater, postcard and colourwork chart.
- `src/main.ts` connects the editor, playback, saved designs and exports.
- `index.html` and `src/style.css` define the responsive studio layout.

## Development

Use pnpm for dependencies. Run `pnpm install --frozen-lockfile` and `pnpm dev` for local work. Run `pnpm build` before pushing and resolve any type or build errors.

Keep the studio static and browser-only. Use relative asset paths and keep credentials out of client code. Preserve seeded designs, shared links and JSON round trips. Check touch and keyboard interactions when changing the editor.

Keep the title, description, Open Graph metadata, `src/badge.ts` script and `<advent-badge day="2" name="Ugly Sweater"></advent-badge>` in `index.html`. Preserve the calendar links and sharing controls.

Keep `public/preview.png` at 1200 × 630 and refresh it when the sweater visuals change. It doubles as the README cover. Credit any external assets with source links in the README and document the model, agent and available token usage.

## Review and publication

Open one focused pull request from the task branch. Run the build and the checks listed in [development](docs/development.md). Keep QA captures in Actions artifacts. Use the existing task branch for fixes and validation.

The repository owner reviews, merges and decides whether to remove branches. GitHub Pages builds and verifies releases from main through `.github/workflows/pages.yml`.

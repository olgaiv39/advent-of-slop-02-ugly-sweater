# Knit Happens

*The Algorithmic Knitting Studio*

Design an improbable Christmas sweater in a browser-based colourwork workshop. The procedural sweater has separate knitted panels, shaped sleeves, ribbing and a cast-on animation.

[Open the live studio](https://olgaiv39.github.io/advent-of-slop-02-ugly-sweater/)

[![Three knitted sweaters in Nordic, binary and glitch patterns](public/preview.png)](https://olgaiv39.github.io/advent-of-slop-02-ugly-sweater/)

[Desktop](screenshots/desktop.jpg) · [Mobile](screenshots/mobile.jpg) · [Nordic](screenshots/nordic.jpg) · [Cellular automata](screenshots/cellular.jpg) · [Maximum ugliness](screenshots/maximum.jpg) · [Printable chart](screenshots/printable-chart.png)

## Pattern algorithms

- **Nordic Geometry** repeats geometric ornaments with adjustable density, repetition and mirrored motifs.
- **Cellular Automata** computes elementary rules 0–255 on a wrapping row. Five classic rules and four starting rows are supplied.
- **Game of Life** uses Conway’s B3/S23 rule on a wrapping square grid. Play, pause, restart or freeze a generation.
- **Fractal Christmas** plots Sierpiński triangles, Pascal parity, recursive Koch edges or symmetric branching trees.
- **Glitch Christmas** uses seeded row displacements, yarn substitutions and misplaced ornaments.
- **Design Your Own** repeats a mouse, touch or keyboard-editable tile with flood fill, symmetry and undo/redo.

## Controls and exports

Choose a preset or generator in **Pattern**. Adjust colour, locks, stitch density and the numeric seed in **Yarn**. The ugliness slider changes motif density, colliding ornaments and yarn substitutions. Its score is a fictional metric derived from the resulting design.

**Knit it** animates the construction from the waistband upwards. Speed and optional needle sounds are available below the worktable. Use the preview zoom buttons and drag to pan, or focus the preview and use +, −, 0 and the arrow keys.

**Finish** offers a transparent 3000 × 2229 sweater PNG, a postcard, a printable decorative colourwork chart and JSON export or import. The chart provides colour placement only. Local edits save in this browser. Shared links and imports open separately from your local draft. Use **Open local draft** to return to it, or **Save as local draft** to adopt the open design. The studio asks before replacing an existing draft. **Copy design link** encodes the open design in a shareable URL.

## Implementation and sources

TypeScript, Canvas and SVG render the patterns and garment locally. Seeded generators make designs reproducible. The renderer caches yarn stitches and reveals an existing garment image during the animation. Needle sounds use Web Audio. Artwork and patterns were made for this page.

Made with GPT-6 in Codex. Token usage was unavailable in the session.

## Local development

Run `pnpm install --frozen-lockfile`, then `pnpm dev` for local work or `pnpm build` for production.

[Advent of AI Slop · Day 2 · Ugly Sweater](https://advent-of-slop.quesma.com/day/2/)

## Docker

Run `docker compose up --build` to serve the production build locally. See the [Docker guide](docs/docker.md) for the port, development and validation commands.

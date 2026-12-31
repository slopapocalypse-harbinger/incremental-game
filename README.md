# Birds vs. Everything

A field notebook about a flock that learns to leave. Staff the birds, spend the stores, and decide what the route is for.

The design, including the critique of the previous game and the pacing targets, is in [docs/DESIGN.md](docs/DESIGN.md).

## Play

[Birds vs. Everything](https://slopapocalypse-harbinger.github.io/incremental-game/)

## Run locally

```bash
pnpm install
pnpm dev
```

The dev server opens at `http://localhost:5173/`. Progress is stored in this browser under `bve.campaign`.

```bash
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm verify
```

`pnpm build` writes the Pages site to `dist-pages/`.

## Saves

Older browser saves are deleted on startup and are not imported. Export from the notebook before you clear browser data; import asks you to confirm before it replaces the run.

# Napplets

This pnpm workspace holds independently buildable Napplet guests. Each app keeps its source and artifact build in its own directory.

- [Discovery catalog](apps/discovery/README.md)

## Napplet Studio

From this checkout, invoke `$napplet-studio` with an idea, for example “Help our running group save routes and share them later.” Studio begins new guests with a focused interview, records acceptance examples in the guest brief, and asks you to confirm its understanding before design. Use `$napplet-understand` for the interview alone. To resume, name the guest and the stage you want to work on.

[Studio workflow](.agents/skills/napplet-studio/SKILL.md) · [Understand interview](.agents/skills/napplet-understand/SKILL.md)

## Playable gallery

[Open the playground](https://macro88.github.io/napplets/). With the repository's pinned Node and pnpm versions, run `pnpm install --frozen-lockfile`, `pnpm gallery:build`, then serve `gallery/dist/` with a local static server. Run `pnpm --filter @napplets/discovery exec playwright install chromium` and `pnpm gallery:verify` for the desktop and mobile smoke test. CI builds and tests pull requests and deploys main to GitHub Pages.

Each app has a permanent page keyed by its directory under `apps/`. Optional `gallery.json` metadata supplies a category, screenshot filename from `gallery/assets/`, and a `bundledWith` list. Discovery has an offline preview using its built artifact and three signed sample listings. The preview lets visitors browse and search the examples. The sample listings exist only in the demo.

To list a published napplet, commit the publisher's signed kind-35129 event as `apps/<slug>/release.json`. The gallery validates its signature and manifest and derives the address, reviewed event ID, and artifact hash. The RocketShell launch link resolves the latest revision at the named address. Verify compatibility in RocketShell before adding a release. The gallery makes no relay writes.

Bundling and publication are independent. A shell may ship a bundled starting version and later resolve updates at the same publisher and identifier. The gallery exports signed release records and an informational `catalog.json` index. A consuming shell owns its trusted address, manifest and artifact verification, capability review, and fallback to the working bundle.

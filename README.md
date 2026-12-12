# Napplets

This pnpm workspace holds independently buildable Napplet guests. Each app keeps its source and artifact build in its own directory.

- [Discovery catalog](apps/discovery/README.md)
- [Profile viewer and editor](apps/profile/README.md)
- [Shortwave](apps/nearby-group-chat/README.md)

## Napplet Studio

From this checkout, invoke `$napplet-studio` with an idea, for example “Help our running group save routes and share them later.” For a new guest, Studio researches comparable apps, defines a quality rubric and interviews you one decision at a time. Confirm the brief and review the design before development. Studio verifies the build and scores it against the rubric. Ask for refinement to fix gaps and rerun checks. Publication requires separate authorization. To resume, name the guest and the stage you want to work on.

[Studio workflow](.agents/skills/napplet-studio/SKILL.md) · [Research and benchmark](.agents/skills/napplet-research/SKILL.md) · [Understand interview](.agents/skills/napplet-understand/SKILL.md) · [Evaluate and refine](.agents/skills/napplet-evaluate/SKILL.md)

### One pull request per napplet

Give each new napplet or update its own feature branch and pull request into `main`. Keep the brief, code, tests and gallery changes for that napplet together. Merge only after the **Playable gallery** workflow's **build** job and any other required checks pass on the latest PR commit. Push fixes to the same branch and wait for fresh CI results after every change.

### Guest verification

After the interview, Studio uses the [pinned upstream Napplet skills](studio/upstream/napplet-web/README.md) for design, SDK usage, implementation, interface layout, interoperability and conformance testing.

```sh
pnpm install --frozen-lockfile
pnpm exec playwright install chromium webkit
pnpm guests:verify
pnpm guests:quality
```

Each package under `apps/` owns a README and a `verify` script that builds `dist/index.html`. Studio runs that script, then the pinned upstream conformance CLI against the built directory. A guest using React also declares an exact `react-doctor` dev dependency and a `quality:react` script. Discovery uses plain TypeScript. CI runs these checks before deploying the playground.

For a release candidate, run `pnpm exec napplet-conformance apps/<slug>/dist --manifest <signed-event.json>` against the matching current-format release bytes. Keep the signed release check separate from subsequent development builds. The guest README should tell readers how to use the app, what capabilities it needs, how to verify a build and where the signed release or preview is available.

AISlop scans authored guest code from the workspace root, with the lockfile in scope. Its diagnostics are advisory. CI prints engine coverage and saves the JSON report as `guest-source-quality`. The initial Discovery baseline covered 13 files with four warnings: a redundant spread, the size of `main.ts`, the build script printing the artifact digest, and malformed server hints returning false. Review the last two in their intended contexts. For a local JSON report, pass an output filename to `pnpm guests:quality`.

## Playable gallery

[Open the playground](https://macro88.github.io/napplets/). With the repository's pinned Node and pnpm versions, run `pnpm install --frozen-lockfile`, `pnpm gallery:build`, then serve `gallery/dist/` with a local static server. Run `pnpm --filter @napplets/discovery exec playwright install chromium` and `pnpm gallery:verify` for the desktop and mobile smoke test. CI builds and tests pull requests and deploys main to GitHub Pages.

Each app has a permanent page keyed by its directory under `apps/`. Optional `gallery.json` metadata supplies a category, screenshot filename from `gallery/assets/`, and a `bundledWith` list. Discovery has an offline preview using its built artifact, signed sample listings and public recommendations. The preview lets visitors browse and search the examples. The sample listings exist only in the demo.

To list a published napplet, commit the publisher's signed kind-35129 event as `apps/<slug>/release.json`. The gallery validates its signature and manifest and derives the address, reviewed event ID, and artifact hash. The RocketShell launch link resolves the latest revision at the named address. Verify compatibility in RocketShell before adding a release. The gallery makes no relay writes.

Keep one source for each first-party napplet here. For a given release, use the same verified HTML bytes in the gallery, the Hypergolic bundle and its signed named publication. A shell may ship a bundled starting version and later resolve updates at the same publisher and identifier. The gallery exports signed release records and an informational `catalog.json` index. A consuming shell owns its trusted address, manifest and artifact verification, capability review, and fallback to the working bundle.

## Publishing with Amber

The [release workflow](studio/releases/README.md) prepares a tested CI artifact, pairs with Amber locally, and verifies the signed release at its download servers and relays.

# Long Form

Open a title to read a public NIP-23 article. Tap its byline to visit the author and switch back to the reader to continue from the same paragraph.

The reader requires Outbox to find kind-30023 articles and kind-0 author metadata. It uses the `d` tag and author to group revisions. Optional Resource loads photographs, Theme supplies page colors, and Intent opens `napplet:profile/open` with the article's `pubkey`. The text remains readable with any of these capabilities absent. Optional instance-scoped Storage keeps the article and paragraph position across a guest remount after a profile handoff. Without it the open reader retains its live scroll position.

The body displays plain paragraphs and Markdown headings. It treats embedded markup as text. If an article has an `image` tag, its image appears above the title.

Run `pnpm --dir apps/long-form build` and `pnpm --dir apps/long-form run verify` from the workspace root. Run `pnpm exec napplet-conformance apps/long-form/dist` against the resulting unsigned HTML. The browser scenarios cover author delivery, a declined handoff, return after a remount, and article revision selection. See the [guest brief](brief.md).

# Podcast family redesign

15 December 2026 · Studio design for Matt's review · [Brief](brief.md) · [0.2.0 handoff](design.md)

Matt wants Podcast to have the best UI and UX of any podcast app, starting with people who are new to podcasts. Studio's first-party napplets must also look like one family. The current Profile napplet is the reference for that family. This design rebuilds Podcast from Profile's parts and turns those parts into a shared family kit that every Studio napplet can use.

This document replaces the screen studies, the Home description and the visual parts of the layout section in the [0.2.0 handoff](design.md). That handoff's playback and state rules, build spec, host readiness gates and accessibility rules still apply unless this document changes them.

![Five dark screens following a newcomer: a first-open Home with a Start here episode, the player with a chapter scrubber, the Low Orbit show page, a returning Home with Continue and shares from people they follow, and Up next with the episode playback returns to.](design/family-redesign-dark.jpg)

![The same five screens in the light appearance, with paper surfaces and rust actions.](design/family-redesign-light.jpg)

The studies follow one newcomer. They open Podcast for the first time, play an episode from the list, open its show, and come back the next day to play an episode a friend shared. The shows, people and artwork are invented.

## Decisions

Matt made these decisions on 15 December 2026:

- **Newcomers come first.** Design for someone who has never used a podcast app, such as an occasional Spotify listener.
- **The draft experience benchmark keeps its full newcomer study.** That means 8–12 participants, compared head to head with Spotify and Apple Podcasts.
- **The family look is Profile's.** It is the Two Horizons and Coast Journal direction from the brand guide, as Profile ships it today. Matt rejected three alternative family directions in favour of improving from Profile.
- **Studio picks the starter episodes** that a brand-new listener sees first.
- **Build a shared family kit first.** Podcast adopts all of it. Profile moves onto it to prove the kit reproduces Profile. The other napplets adopt it later, each in its own change.
- **The family rules apply to Profile too** (17 December). After seeing before-and-after captures, Matt approved three visible Profile changes: sans screen headings, one accent fill on the Zaps tab, and stronger field borders.

## Goals, non-goals and anti-goals

**Goals**

- A newcomer hears something worth hearing within their first minute, without following, signing in or setting anything up.
- Podcast reads as Profile's sibling, using the same colours, type, banner with overlapping picture, buttons, tabs and rows.
- Any Studio napplet can take the family look from one kit, so the family cannot drift apart.
- Podcast is scored against the draft experience benchmark, alongside the existing reliability rubric. The benchmark is still a draft, so it does not gate 0.3.0. Where it disagrees with this design, see [Differences from the draft benchmark](#differences-from-the-draft-benchmark).

**Non-goals**

- Restyling Notes, Discover, Nearby Group Chat or Shortwave in this project.
- New abilities that depend on Hypergolic. Speed and the sleep timer work as in 0.2.0 (see Player). Durable downloads and Wi-Fi transfers also stay as 0.2.0 handles them.
- Algorithmic recommendations. Nothing is labelled "For you". There is no "played by" signal, because Nostr has no public record of listening.
- Changing how Profile looks or behaves, apart from the three family-rule changes Matt approved on 17 December (see Profile moves onto the kit).
- Web fonts. Hypergolic has no shared-font mechanism yet.

**Anti-goals.** The work fails, even if it functions, if any of these are true:

- A screen has more than one control filled with the accent colour.
- A newcomer must follow a show, sign in or configure anything before their first play.
- The kit makes another napplet carry Podcast-only parts, changes the single-file artifact, or adds any runtime network access.
- A screen loses its controls or its meaning when artwork is missing.
- Any text, meaningful glyph, focus ring or field border fails the kit's contrast rule in either appearance.

## Constraints

- Each napplet ships as one self-contained `index.html` (NIP-5D). Its content security policy allows fonts and images only from `data:` and `blob:` URLs, and no direct connections. The kit is therefore build-time only: Vite inlines its CSS and code into each napplet.
- All network access goes through the shell: OUTBOX for relays and RESOURCE for artwork and feeds.
- Hypergolic 0.6.1 owns playback speed, the sleep timer and saving audio for offline use. Each new audio source may need the listener's approval in the shell.
- The shell's theme provides background, text and primary colours. Without it, napplets follow the system's light or dark setting.
- Touch targets are at least 44 pt on iOS and 48 dp on Android. Tappable episode titles are at least 48 × 48 CSS pixels, as the brief requires.
- Georgia is not installed on Android. There, the family serif falls back to the platform serif.
- Hypergolic's edge-swipe strip is off by default, so napplets use the full width.
- The pinned [napplet UI rules](../../studio/upstream/napplet-web/skills/napplet-ui/SKILL.md) apply. In particular, Podcast never shows its own name, a tagline or app-style header. Episode, show and person names are content and may be large. Avoid `hero`, `eyebrow` and `masthead` in class names, as the guidance test checks.
- The family deliberately keeps Profile's touch-first density instead of those rules' compact defaults (13–14px text, 28–32px controls, 8px padding). Hypergolic is a phone shell and the brief requires 44 pt and 48 dp targets. The regular and wide tiers may tighten spacing, but not target sizes.
- The brief's first-release promises stand. In particular, Add RSS feed stays visible on Home at first launch.

## Approaches considered

| Approach | What it means | Trade-off |
| --- | --- | --- |
| **Shared family kit first** (chosen) | Move Profile's tokens and parts into one workspace package. Podcast uses all of it, Profile switches to it, and others follow later. | More work up front and a change to Profile. In return the family cannot drift, and later napplets get the look almost for free. |
| Podcast only | Copy Profile's parts into Podcast's own CSS. | Fastest visible change. Keeping the family consistent becomes manual work, and a later kit would mean redoing it. |
| Whole family now | Build the kit and restyle every napplet alongside Podcast. | The family is consistent soonest, but Podcast waits and there is far more to review and test. |

## The family kit

Studio's [first-party design rules](../../.agents/skills/napplet-studio/family-design.md) are the source of truth for the rules in this section. If the two ever disagree, that page wins and this section should be updated to match.

### Contents

A part joins the kit when at least two napplets use it. In this project the two users are Profile and Podcast. Podcast's bottom navigation and mini player stay in Podcast until a second napplet needs them.

| Part | Specification |
| --- | --- |
| Base tokens | Dark (Two Horizons): background `#211e1d`, ink `#f7efe6`, accent `#f5a04b`, on-accent `#121c18`. Light (Coast Journal): background `#f5f2e9`, ink `#252c29`, accent `#aa4708`, on-accent `#fffdf6`. These are Profile's current values. |
| Derived tokens | Muted: 70% ink mixed into the background. Line: 25% ink. Surface: 6% ink. Edge, for standalone card borders: 11% ink. Tint, for indicators that are not buttons: 18% accent, Profile's placeholder value. All are mixed with `color-mix` in sRGB, so a theme colour from the shell flows through every derived token. Page padding `clamp(16px, 4.5vw, 30px)`. |
| Type | The serif stack, Georgia then the platform serif, bold, letter-spacing −0.04 to −0.045em, line-height 1.12. It is used for **at most one title per screen, and only for content**: an episode, a show or a person. Screen labels such as Up next or Edit profile use the sans, bold, at most 1.25rem (20px). In a compact toolbar they may be body size. Everything else uses the system sans at a 16px/1.5 base. Times and durations use tabular numerals. |
| Shape | Buttons and icon buttons: radius 0.6–0.65rem. Fields: 0.5rem. Attachment cards: 0.65rem. Standalone cards such as the return card: 0.8rem. Artwork and portraits: 22%. Avatars: 24%. Sheets get the most generous radius. Banners meet the screen edges. |
| Theme | One `applyTheme` replaces the two copies in Profile and Podcast. It maps shell background, text and primary to background, ink and accent, accepting any CSS colour the browser supports. It resolves the primary to sRGB, as Podcast does today, and sets on-accent to black or white by relative luminance (threshold 0.179). Without the theme domain it falls back to `prefers-color-scheme`. |
| Banner and portrait | A full-width banner, then a rounded-square portrait with a 4px background-coloured border overlapping the banner by half its height. An optional icon button sits at the right of the portrait row. An optional overlay bar holds glass icon buttons on the banner: 55% background mixed with transparent, plus a backdrop blur. |
| Buttons | **Primary**: accent fill, on-accent text, weight 600. **Secondary**: line-coloured outline. **Icon button**: 44px, line outline, accent glyph. By default, labels wrap to two lines rather than overflow at narrow widths or with large text. Profile keeps its one-line labels between 301 and 420px as a local rule. |
| Tabs | Muted labels. The selected tab is ink at weight 650 with a 3px rounded accent underline. An optional count follows the label in muted text. |
| Rows and feed posts | Rows: artwork or avatar, a title at weight 650, a muted meta line, an optional trailing icon button, separated by hairlines. Feed posts (Profile's notes): avatar, name, age, inert text and an optional attachment card on the surface colour with no border, as in Profile. |
| Small parts | Section header with optional "See all" link, compact toolbar for screens without a banner, progress bar, status line, empty-state line with one link, focus ring (3px accent outline at a 3px offset, as in Profile), and a shared stroke-icon sprite for common glyphs (share, back, close, link, plus, search, play, pause). |

### Colour rules

- **One accent fill per screen.** Only the main action is filled. Everything else that acts uses an outline icon button or an accent text link. A test enforces this rule (see Verification).
- **The accent marks actions, links, focus, the selected tab and what is playing now** (progress, equaliser bars, the playing title). This follows the brand guide. Everything else stays neutral.
- **Artwork brings the colour.** Hue other than the accent comes only from artwork and photography, plus semantic status colours, which always appear alongside words.
- **Contrast.** Text meets 4.5:1 against its background. Meaningful glyphs (icon-button glyphs, play icons), focus rings and the selected-tab underline meet 3:1. The outline of a button that already has a text label or a 3:1 glyph is decorative and exempt. Field borders identify the field and meet 3:1. They use a field-line token of 60% ink, which gives 6.05:1 in dark and 3.82:1 in light against the page.
- **No raw colours.** A lint check rejects raw colour values in napplet CSS outside the kit's tokens, so a napplet cannot drift by hard-coding a shade.

### Where it lives and how it builds

- It is a workspace package at `packages/family-kit`, named `@napplets/family-kit`. Add `packages/*` to `pnpm-workspace.yaml`.
- It exports the stylesheet and the theme module. Napplets import both, and Vite inlines them into the single-file build. It has no runtime dependencies.
- Extend `studio/scripts/guest-quality.mjs` to cover `packages/*`. `verify-guests.mjs` only walks `apps/*`, so the kit is never treated as a guest.
- The kit's README documents each part, with a static sample page that shows every part in both appearances.
- Studio's checks run the contrast check, the raw-colour lint and the one-accent-fill count for **every napplet that imports the kit**, not only Podcast. They fit naturally in `guest-quality.mjs` or a new family check beside it. A napplet that needs an exception records it in the family rules with Matt's approval.

### Documentation for future work

- [`family-design.md`](../../.agents/skills/napplet-studio/family-design.md) holds the family rules, and the Studio skill sends every design and build there first.
- The kit's README specifies each part. Its sample page is the visual reference for new napplets.
- The root `AGENTS.md`, imported by `CLAUDE.md`, points every Codex or Claude Code session at the Studio skill and the family rules.
- When a rule changes, update `family-design.md` and the kit together, in the same change.

### Profile moves onto the kit

Profile replaces its own token, button, tab, banner and row styles with the kit's, and keeps Profile-only styles local. It also takes three approved changes:

1. **Screen headings use the sans.** Edit profile, Manage relays, Share profile and their result headings use the bold sans at 1.25rem. The serif stays for the person's name.
2. **One accent fill on the Zaps tab.** The selected Received or Sent option is raised on the background with an accent label at weight 650, instead of being filled with the accent.
3. **Field borders use the field-line token** (60% ink) instead of line (25%).

To prove nothing else changed, take screenshots before and after at 320 × 560, 390 × 844 and 900 × 600, in both appearances and with the shell theme applied. Compare them pixel for pixel. Only anti-aliasing, the three changes and the content movement they cause may differ. The 17 December captures, made with a temporary overlay on the current build, show the expected result. Profile's built hash will change. Releasing Profile is a separate decision for Matt.

## Podcast screens

### Home

Home has two states. **First visit** means the library holds no listening state: no saved position, queue entry, bookmark, follow or finished episode. Any of those makes it a **return**.

| Part | Behaviour |
| --- | --- |
| Top section | One episode with the banner and portrait from its artwork, a context line, the serif title and the screen's one primary button. In order of preference:<br>1. The unfinished episode: "Continue · *show*", a progress bar with "*n* min left" and a full-width **Resume**.<br>2. The newest unstarted episode from a followed show: "New from *show*", one line of description with the length when known, **Play episode**.<br>3. The first starter the listener has not started: "Start here · *show*", one line of description, **Play episode** and **About the show** (secondary, opens the show page).<br>First visit always shows the starter. |
| Add RSS feed | The line "Already listen in another app? **Add RSS feed**" sits directly under the top section's actions on first visit, so it is on the first screen. On return it heads the Explore list. It stays visible while loading, with no results, and when a relay is unavailable. |
| Lists | Up to three tabs, each shown only when it applies. **Shared**: posts from people the listener follows that carry a playable episode. It needs identity access, follows and at least one post. **New**: new episodes from followed shows, with a count. It needs a follow. **Explore**: recent Nostr episodes. It is always present. With a single tab there is no tab bar, and the list is headed "New on Nostr" with **See all**. First visit therefore shows Explore alone, as in the study. Home remembers the last tab. On the first return it opens New when followed shows have new episodes, then Shared when it has posts, then Explore. |
| Rows | Artwork, title, and show · length · age. One trailing outline Play button starts the episode immediately, with no follow needed. Tapping the title opens episode details without starting audio, as in 0.2.0. Add to queue lives in episode details (Play next, Add last) and on shared posts. |
| Shared posts | Each post uses Profile's layout. The attachment card shows artwork, title, and "*show* · from 12:04" when the post carries a time, otherwise the length. It has outline **Add to queue** and **Play** buttons. Play starts at the shared time when the source can seek. Posts whose episode cannot be resolved to something playable are left out. |
| Mini player | Hidden while the top section shows the episode that is loaded in the player, because that section already is the player. It appears once the listener scrolls past it, with a short slide or fade that is skipped under reduced motion. |
| Empty New | "New episodes from shows you follow appear here." followed by one **Find shows** link to Search. |
| Without relays | The starter comes from the events bundled in the build, so the top section still appears and plays. Explore says what is unavailable and keeps the saved library usable. |

### Player

| Part | Behaviour |
| --- | --- |
| Header | A banner from the episode artwork with overlay buttons **Close** (chevron down) and **Share this moment**. A 136px portrait, the serif title, and the show name as an accent link to the show page. |
| Scrubber | When chapters exist, the bar is split into chapter segments with a knob. Otherwise it is one bar. Below it are elapsed time and "*n* min left", then "Chapter *n* of *m* · *title*". Dragging, adjustable seek and the skip buttons all work, and seeking only shows as done once the player reports the new position (0.2.0 rule). |
| Transport | **Back 15**, **Play/Pause** (the screen's one accent fill), **Forward 30**. Forward 30 and chapter jumps appear only when the session can seek. Source approval, buffering, playing and paused stay distinct states, as in 0.2.0. |
| Tools | **Speed** and **Sleep** open Podcast's Playback controls view, as in 0.2.0. No SDK action can open the shell's own menu. When the host offers the optional listening interface, that view sets a speed per show and a sleep timer, and the buttons show the current rate and the chosen timer ("15 min", "End of episode"). Otherwise the view explains that the player's speaker menu holds these controls, and the buttons show labels without values. **Bookmark** saves privately in one tap and confirms "Saved at 21:40". |
| Tabs | **Chapters**, **Transcript**, **Details**. Hide Chapters or Transcript when the episode has none. Details (show notes) is always present. It is not called "Notes", because Notes means posts elsewhere in the family. Transcript has a find field, timed lines with the current line highlighted, and tap-to-play from a line when the source can seek. Untimed text stays readable and searchable. |

### Show page

| Part | Behaviour |
| --- | --- |
| Header | Banner and portrait from the show artwork, a back overlay button, and a share icon button in the portrait row. Below them: the serif show name, a byline with the host name from kind 10154 `p` tags with the `host` role (falling back to the feed hostname for RSS, or nothing), a two-line description that expands, and the website link in accent. |
| Actions | Before the listener has started anything from the show: **Play newest** primary, **Follow** secondary. After they have started an episode and before following: **Follow** primary, **Play newest** secondary. Once following: **Play newest** primary, **Following** secondary, which unfollows after confirmation. |
| Tabs | **Episodes**, **About**, and **Shared** with a count, hidden when there are no shares or no identity. Episode rows show date · length, title, a two-line description and an outline Play button. The playing episode has an accent title, equaliser bars, progress and time left. Finished episodes say "Played". |
| Pasted RSS feeds | The same page. Artwork is never requested for an unverified pasted feed (existing rule), so the missing-artwork treatment applies. |

### Up next

| Part | Behaviour |
| --- | --- |
| Toolbar | **Up next** at body size, "about *n* h *m* min in all" when every duration is known, and an outline **Edit** button. |
| Playing | A row with equaliser bars and time left. |
| Return | When the current episode interrupted another, a card titled "Then back to where you were" sits between Playing and the queue. It has a tinted return icon, the episode, "*show* · from 21:40" and an outline **Resume** button. This is 0.2.0's Resume at behaviour, made visible. |
| After that | Queued rows, each with an outline Play button. Edit reveals Move up, Move down and Remove, as today. |
| Empty | "Nothing queued yet. Open an episode and choose Add last, or use + on a shared post." |

### Shared parts and other views

- **Mini player**: artwork, title, "*time left* · *show*", an outline Play/Pause, and a 2px accent progress line on its top edge. Tapping the title opens the player. It is hidden on the player and while Home's Continue section is visible.
- **Bottom navigation**: Home, Search, Queue, Library. The Queue badge counts the return episode plus queued episodes. The active item is ink with a 3px accent bar.
- **Search, Library, share preview, transcript paste and the remaining views** get the kit's parts (toolbar, rows, tabs, fields, buttons) with their 0.2.0 layout and behaviour. The share preview keeps its explicit public-audience wording and Cancel.
- **Missing artwork**: the banner shows the surface colour with a faint accent-tinted gradient. The portrait shows the surface colour with the show's initial in the serif. All controls and text remain.

### Motion

Equaliser bars animate only while audio plays. The mini player's entrance is the only other transition. Both are removed under reduced motion. There is no ambient motion.

### Layout tiers

The 0.2.0 tiers stay. The studies show the compact tier.

| Tier | Change in this design |
| --- | --- |
| Tiny, below 240 px | No banner or portrait. Title, time and one transport action, as in 0.2.0. |
| Compact, 240–479 px | The five studied screens. At 320 px and with large text, buttons wrap and the page scrolls. |
| Regular, 480–900 px | List beside detail. The banner spans only the detail column. |
| Wide, above 900 px | Home list, player and Up next side by side. The banner sits in the player column. |
| Short height | Collapse the banner first, then the portrait. Keep title, time and transport. |

## Data for the new screens

| Need | Source | Without it |
| --- | --- | --- |
| Starter episodes | A NIP-51 public set signed by Podcast's release publisher (`1e870530…cd09` in [the release policy](../../studio/releases/podcast.json)). Kind 30004, `d` tag `podcast-starters`, one `e` tag per kind 54 episode with a relay hint, in display order. Podcast queries it through OUTBOX, uses the newest by `created_at`, and stores it with the library. The build also ships the signed kind 54 events and their kind 10154 show events, verified on load, so the first screen works without relays. Artwork is not bundled. Starters are Nostr episodes only in this version: an RSS item cannot be resolved from a NIP-73 identifier without a feed URL. | Use the bundled events. Audio plays through MEDIA. Artwork uses the missing-artwork treatment until RESOURCE fetches it. |
| Shared posts | The listener's public key through the identity domain, their kind 3 follow list (as Notes reads it), then bounded OUTBOX queries for recent kind 1 posts by followed authors. Keep posts that quote a kind 54 episode with a `q` tag, or that carry an `i` tag `podcast:item:guid:…` for an episode already in the library. Read the time from Podcast's literal "Start at mm:ss" or "Start at h:mm:ss". | Hide the Shared tab. Nothing is signed or published by reading. |
| New episodes | Followed shows from the library: kind 54 by followed publishers since the last check, plus followed RSS feeds refreshed through RESOURCE. | "New" shows its empty line. |
| Lengths | The `duration` tag when present (NIP-F4 does not define one yet) or the RSS item duration. After playback starts, the duration the player reports. | Leave out the length. |
| Artwork | Kind 54 `image`, else the kind 10154 `image`, fetched through approved RESOURCE. The banner reuses the portrait's blob URL with a CSS blur. | The missing-artwork treatment. |

Add `identity` to Podcast's optional domains in `vite.config.ts`. Podcast only reads the public key. Publishing still happens solely through the reviewed share action.

The NIP-51 sets table lists kind 30004 for articles and notes. Using it for kind 54 episodes falls outside the table, though NIP-51 allows lists to reference anything. If that proves a problem, a dedicated kind can replace it without changing the screens. Studio needs a small signing step for the set, using the same Amber publisher as releases. Studio refreshes the list as needed. Podcast shows each starter until the listener has started it.

**Release blocker for 0.3.0:** Matt chooses the starter episodes and signs the set with the Podcast publisher key, and the bundled events are taken from that signed set. Studio can propose a shortlist of short, newcomer-friendly Nostr episodes.

**Listening history.** The 0.2.0 library deletes a position when an episode finishes and keeps no history. Add a list of finished episode IDs to the versioned library record, capped at the most recent 1,000, with a version bump and a migration that starts 0.2.0 libraries with an empty history. An episode is **started** when it has a saved position or is finished, and **finished** after natural completion. Start here skips started starters. The top section skips started episodes from followed shows. The show page's buttons depend on whether any episode of the show was started. Rows say "Played" for finished episodes.

## Hypergolic dependencies

These carry over from 0.2.0 and now touch new controls:

- **Speed and sleep**: the release shell keeps these in its speaker menu, which Podcast can only point to. The optional listening interface on development shells lets Podcast set them. Both paths stay, as in 0.2.0.
- **Source approval**: playing a shared or starter episode may need approval. The return card and Resume preserve the listening plan while the listener decides.
- **Seeking**: Forward 30, chapter jumps, timestamped shares and transcript taps require a session that can seek.
- **Shared fonts**: the serif renders as the platform serif on Android until Hypergolic offers shared fonts. A draft Hypergolic issue proposing them awaits Matt's review.

## Differences from the draft benchmark

The draft experience benchmark predates the decisions above. For 0.3.0 this design wins where they disagree. Revise the benchmark before adopting it.

| Draft benchmark check | This design |
| --- | --- |
| A mini player on every screen | Hidden while Home's top section already shows the loaded episode. |
| Speed and sleep values always visible | Values appear only when the host reports them. |
| Accent colours taken from artwork | The family accent is fixed. Artwork colours only the banner and portrait. |
| Text at 200% in German and Arabic | Podcast is English only. Large text up to 200% is still checked. |
| Undo after a big scrub ("Back to 10:00"), an animated add-to-queue with a live count, and six playable items within 3 s with relays unreachable | Not in 0.3.0. They are candidates for a later release. The bundled starter events could cover the offline item. |

The benchmark's check against raw colour values outside the token package is adopted (see Colour rules).

## Verification

- **Kit**: Profile's before-and-after screenshots match, as described above. An automated check applies the contrast rule to every token pair in both appearances and against the shell's default theme.
- **Podcast tests**: update the existing Chromium and WebKit suite for the new markup and keep every brief acceptance example passing. New tests cover:
  - Start here from the bundled list with OUTBOX refused.
  - The top section's order of preference and the first-visit and return states.
  - Hiding and showing the mini player.
  - Shared hidden without identity.
  - The missing-artwork treatment.
  - 48 × 48 title targets.
  - The one-accent-fill rule: count controls whose computed background is the accent in each view, and expect exactly one where a main action exists.
- **Design review**: capture real-build studies at compact and wide sizes, in both appearances and with large text. Place them beside Profile for the family check. Score Podcast against the draft experience benchmark, and run the newcomer study once the benchmark is adopted.
- **Devices**: walk the five journeys on Android and iPhone with VoiceOver and TalkBack, including source approval and a locked-screen return.
- **Version**: Podcast 0.3.0.

## Left to the builder

- Token and class names, the kit's file layout, and whether parts ship as CSS only or with small render helpers.
- Which glyphs go into the shared icon sprite.
- Relay query windows, batch sizes and caching for Shared and New.
- The signing script for the starter set and the bundled copy's file format, within the decisions above.
- The details of the mini player's entrance.
- How the work splits into changes. A sensible order: the kit with Profile's move, then Podcast's existing views on the kit, then Start here, the show page, the Up next return card, and finally Shared.

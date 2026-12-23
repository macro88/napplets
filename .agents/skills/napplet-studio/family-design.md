# First-party napplet design

Studio's first-party napplets look and behave like one family. The rules on this page are the source of truth for every first-party napplet. Profile is the reference implementation. Use the [family kit](../../../packages/family-kit/README.md) for colours, controls, icons and theme updates. Compare both appearances on its [sample page](../../../packages/family-kit/sample.html).

Add `"@napplets/family-kit": "workspace:*"` to dependencies, run `pnpm install`, import `@napplets/family-kit/family.css` before local CSS and pass initial and changed shell themes to `applyTheme` from `@napplets/family-kit/theme`. Change these rules and the kit together.

Where the pinned [upstream UI skill](../../../studio/upstream/napplet-web/skills/napplet-ui/SKILL.md) disagrees with this page, this page wins. The differences are listed under Layout and density.

## Appearances and tokens

**Two Horizons** is the dark appearance and **Coast Journal** the light one. The shell's theme, when present, replaces the base tokens. Derived tokens are `color-mix` blends in sRGB, so they follow whatever theme the shell supplies.

| Token | Two Horizons | Coast Journal | Use |
| --- | --- | --- | --- |
| Background `--bg` | `#211e1d` | `#f5f2e9` | Every surface the napplet draws |
| Ink `--ink` | `#f7efe6` | `#252c29` | Text and icons |
| Accent `--accent` | `#f5a04b` | `#aa4708` | Actions, links, focus, selection, what is playing |
| On-accent `--on-accent` | `#121c18` | `#fffdf6` | Text on an accent fill. With a shell theme, black or white by luminance |
| Positive `--positive` | `#8fdea0` | `#287849` | Reachability indicator alongside a text label |
| Muted `--muted` | 70% ink | 70% ink | Secondary text and metadata |
| Line `--line` | 25% ink | 25% ink | Hairlines and decorative button outlines |
| Field line `--field-line` | 60% ink | 60% ink | Text-field borders |
| Surface `--surface` | 6% ink | 6% ink | Fields, attachment cards, the mini player |
| Edge `--edge` | 11% ink | 11% ink | Borders of standalone cards |
| Tint `--tint` | 18% accent | 18% accent | Indicators that are not buttons |

Apply the shell theme with the kit's theme helper. It maps background, text and primary to background, ink and accent. Without the theme domain, follow the system's light or dark setting.

## Type and shape

- **Serif for content, sans for everything else.** Use the serif stack (Georgia, then the platform serif), bold, letter-spacing −0.04 to −0.045em, line-height 1.12, for at most one title per screen. That title must be content: a person, a show, an episode or an article. Screen labels such as Edit profile or Up next use the sans, bold, at most 1.25rem (20px). In a compact toolbar they may be body size.
- Body text is the system sans at 16px/1.5. Times, durations and counts use tabular numerals.
- Buttons and icon buttons have a 0.6–0.65rem radius, fields 0.5rem, attachment cards 0.65rem and standalone cards 0.8rem. Artwork and portraits are rounded squares at 22%, avatars 24%. Sheets get the most generous radius.
- **The signature is a full-width banner with a rounded-square portrait overlapping it.** Use it on screens about one person or one thing with artwork, such as a profile, a show or an episode. The banner meets the screen edges. Use the tinted portrait placeholder for people and `.no-art` for shows and episodes. When there is no banner image, blur the portrait's artwork into it. With no artwork at all, show the surface colour with a faint accent gradient, and the portrait as the surface colour with the subject's initial in the serif. Every control and label must survive missing artwork.

## Colour rules

- **One accent fill per screen.** Only the main action is filled. Everything else that acts uses an outline icon button, a secondary outline button or an accent text link. A selected option in a segmented control is raised on the background with an accent label, not filled.
- **The accent marks actions, links, focus, the selected tab or option, and what is playing now.** Everything else stays neutral.
- **Artwork and photography bring every other colour.** Semantic status colours are the only exception, and they always appear alongside words.
- **Contrast.** Text meets 4.5:1 against its background. Meaningful glyphs, focus rings and selection marks meet 3:1. Field borders meet 3:1. The outline of a button that already has a text label or a 3:1 glyph is decorative and exempt.
- **No raw colours.** Napplet CSS uses the kit's tokens, never hard-coded colour values.

## Layout and density

- **No app header.** The runtime shows the napplet's name. Do not repeat it, add a tagline, or use `hero`, `eyebrow` or `masthead` class names. This is upstream rule 1, unchanged.
- **Touch-first density, overriding upstream rule 2.** Hypergolic is a phone shell. Targets are at least 44 pt on iOS and 48 dp on Android, the base text size is 16px, and page padding is `clamp(16px, 4.5vw, 30px)`. Do not use the upstream compact defaults (13–14px text, 28–32px controls, 8px padding). Regular and wide tiers may tighten spacing, but never target sizes.
- **Family parts.** These are primary, secondary and icon buttons; tabs with a 3px accent underline; rows separated by hairlines; feed posts with attachment cards; section headers; compact toolbars; empty-state lines with one link; and a 3px accent focus ring at a 3px offset. The kit's README specifies each part. A part joins the kit once two napplets use it. Until then it stays in the napplet that needs it.
- **Labels wrap.** At narrow widths and with large text, button labels wrap to two lines rather than overflow.
- **Motion carries meaning only.** Examples are a playing indicator or a panel entering. Remove it under reduced motion. No ambient motion.

## Subject, icon and artwork

- Choose a subject that expresses what this particular napplet does. Make a square, text-free icon with a strong silhouette. Inspect it at 24 and 48 pixels in both appearances.
- Use original or licensed imagery and record its source. Photography can anchor discovery, a room list or a reading surface. Leave room for text, forms and trusted review prompts.

## Checking a design

- Design the listing, the first useful action and that action's result together. Inspect the actual artifact in narrow, wide and minimum supported frames. Exercise focus, theme changes, empty states, missing artwork, and the task's failure or offline state.
- Compare against Profile, and against Podcast once its redesign ships, at phone size in both appearances.
- Run `pnpm family:check` for raw colours and missing accent tests. Check the actual primary actions with `accentFills` in each view. The kit tests verify the palette contrast in both family and shell themes. A design that needs an exception gets Matt's approval and a note here.

## Screenshots and release artwork

- Keep the icon and presentation screenshots with the napplet. Capture screenshots from the current build using representative sample content. Include a descriptive alt field and a useful first screenshot at card size. Check the actual feed and detail with the signed metadata format and the shell Resource path.
- Configure the build to derive icon and screenshot hashes from their exact bytes. Retain the images with the tested CI candidate. Inspect the release template, upload each exact blob with its MIME type, and verify readback. A gallery image alone only supplies artwork to the website.

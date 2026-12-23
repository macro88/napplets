# Studio family kit

Profile and other first-party napplets share a visual language. The kit supplies common CSS, theme mapping and icons at build time. Each napplet still builds to an independent HTML file. The kit needs no runtime service, shell-specific API or network connection.

[Open the sample locally](sample.html) to compare Two Horizons and Coast Journal. Both columns show the same static controls. Try a narrow window and enlarged text.

## Adoption

Add `"@napplets/family-kit": "workspace:*"` to the napplet's dependencies and run `pnpm install` at the workspace root. Load the kit before the napplet's own layout rules.

```ts
import "@napplets/family-kit/family.css";
import "./style.css";
import { applyTheme } from "@napplets/family-kit/theme";
```

Pass the initial theme and each theme update to `applyTheme(theme)`. The optional second argument is the root element. The helper maps the shell's background, text and primary colours and picks a readable foreground for the primary action. A background-only theme selects the matching light or dark appearance for the other tokens. Use `--positive` only for a status indicator with a visible text label. Without the theme capability the CSS follows the system appearance. Keep app-specific layout and behaviour in the app. A part joins the kit when two napplets use it.

## Palette

| CSS property | Two Horizons | Coast Journal | Role |
| --- | --- | --- | --- |
| `--bg` | `#211e1d` | `#f5f2e9` | Page |
| `--ink` | `#f7efe6` | `#252c29` | Text and icons |
| `--accent` | `#f5a04b` | `#aa4708` | Action, link, focus and selection |
| `--on-accent` | `#121c18` | `#fffdf6` | Primary label |

Derived colours mix the foreground into the background in sRGB. They follow theme updates.

| Property | Mix | Use |
| --- | --- | --- |
| `--muted` | 70% ink | Secondary text |
| `--line` | 25% ink | Hairlines and decorative borders |
| `--field-line` | 60% ink | Input boundaries |
| `--surface` | 6% ink | Fields and attachments |
| `--edge` | 11% ink | Card border |
| `--tint` | 18% accent | Initials in ink, indicators and glyphs. Never set accent text on tint. |

Use `--letterbox` for video and `--scan-paper` behind scannable codes. Page padding is `--pad`. The system sans stack is `--sans`. Reserve `--serif` for a single content title, such as the name below.

## Components

Use the banner edge to edge. Put the portrait row immediately below. People can use initials on tint. Use the missing-art treatment for an episode or show. Keep controls operable when images fail.

```html
<div class="banner">
  <div class="overlay-bar"><button class="icon-button glass" aria-label="Back">←</button></div>
</div>
<div class="portrait-row"><div class="portrait">M</div></div>
<h1>Mira Vale</h1>
<div class="art no-art"><span>H</span></div>
```

Reserve the only filled accent control for the primary action. Let labels wrap. Use an explicit accessible name on icon buttons. The kit supplies focus rings and disables transitions and animations under reduced motion.

```html
<div class="actions">
  <button class="primary">Follow</button>
  <button class="secondary">Play newest</button>
</div>
<div class="toolbar"><h2 class="screen-title">Queue</h2><button class="quiet">Edit</button></div>
<div class="section-head"><h2>Recent</h2><button class="link">See all</button></div>
<div class="tabs">
  <button aria-pressed="true">Episodes <span class="count">4</span></button>
  <button aria-pressed="false">About</button>
</div>
```

Use a row for a collection. Give the title its own target of at least 48 × 48 CSS pixels. Set `--value` to a validated percentage between 0% and 100%. Provide an accessible label and value for meaningful progress.

```html
<div class="row">
  <div class="art no-art"><span>H</span></div>
  <div class="row-words">
    <button class="row-title">Harbour sounds</button>
    <p class="meta tabular">18 min left</p>
    <div class="progress" style="--value:40%" role="progressbar" aria-label="Played" aria-valuenow="40"></div>
  </div>
  <button class="icon-button" aria-label="Add to queue">+</button>
</div>
```

Keep an attachment inside its post. Use a standalone card to separate a related task.

```html
<div class="feed">
  <article class="note">
    <div class="note-head"><span class="mini-avatar">L</span><strong>Lena</strong><time datetime="2026-12-03">3 Dec</time></div>
    <p class="note-text">Hear the bell at 12:04.</p>
    <div class="attachment">Harbour sounds</div>
  </article>
</div>
<div class="card"><p class="empty">Nothing queued. <button class="link">Find shows</button></p></div>
```

Pair inputs, textareas and selects with visible labels. Keep status messages close to the action.

```html
<div class="field"><label for="name">Display name</label><input id="name"></div>
<p class="message" role="status">Draft saved on this device.</p>
```

Import `iconPaths` for DOM construction or `iconMarkup("share")` for trusted templates from `@napplets/family-kit/icons`. Use the `.icon` class and a 24 × 24 viewBox. The eight decorative glyphs are share, back, close, link, plus, search, play and pause.

## Verification

Use named imports for `accentFills` and `contrastOf` from `@napplets/family-kit/testing` in browser tests. Call the probe directly in a `test()` body so the Studio check can find it. Check the expected action by name on each screen, including states where there should be none.

```ts
expect(await page.evaluate(accentFills)).toEqual(["Follow"]);
expect(contrastOf(borderColour, backgroundColour)).toBeGreaterThanOrEqual(3);
```

The probe also accepts a selector or element for isolated previews. Use computed colours against an opaque background. Text requires 4.5:1, meaningful glyphs, focus, selection and field boundaries require 3:1.

Run `pnpm --dir packages/family-kit test`, `pnpm studio:test`, `pnpm family:check` and the adopting napplet's verification from the workspace root. The static check looks for raw colours and missing probe tests. Browser tests exercise the actual controls.

Change [family-design.md](../../.agents/skills/napplet-studio/family-design.md) and the kit together.

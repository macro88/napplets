# Chessmesh design review

[Approved brief](../brief.md) · [Build specification](build-spec.md) · **Visual direction approved · 25 December 2026**

## From the first tap to the first reply

Give **Play nearby** the only filled button on the opening screen. Let a player share one phone or practise without setting up a connection. Use the sunset scene here, then give the full width to the board. Both views show the same move, clocks and controls. A player can change the rendering without disturbing their opponent.

![Two Horizons. Play, Classic and Battle after the same knight capture](two-horizons.png)

![Coast Journal. Same three views in daylight](coast-journal.png)

The position is a test of legibility. After **1.e4 e5 2.Nf3 d6 3.Bc4 Bg4 4.Nc3 Nc6 5.Nxe5**, can you see that Black's bishop can take the queen on d1? The trap finishes **5...Bxd1 6.Bxf7+ Ke7 7.Nd5#**. The same moment connects the capture, taunt, replay and return challenge.

## Finding the right person

The benchmark measures the entire journey through the first reply, including shell actions and approvals. On an existing link both players choose **Play nearby**. Keep the screen listening while they connect. If exactly one verified opponent is also waiting, show that person's terms immediately. No room creation, host role or second search. If no route appears, leave the two local choices in reach.

![Portable guest with one willing player](nearby.png)

The busy-cabin test adds an unrelated phone. Show only current, verified, willing players. Do not rely on the displayed name or illustration. The first panel shows Alex choosing between two players. The next two show Finn accepting and looking at the board from Black's side. Challenge and acceptance express readiness for a fresh game. Explicit **Ready** on both phones is reserved for recovery.

![Several willing players, incoming terms and the first turn](challenge.png)

### A separate idea for shells

The native top bar and centre sheet below belong to a **proposed generic shell**, outside Chessmesh. Only a shell that actually offers the transport can label the control **Connect via BT FIPS**. One tap there would start discovery from the open game. For new devices the shell compares codes with the players and explains what will be saved. On return, the pending search continues. The right panel requires both a verified link and fresh game intent.

![Optional shell action over the guest, trusted first connection and automatic return](shell-study.png)

Current [Neighbor](https://github.com/napplet/naps/blob/e17ceb62a74f6bbbc29b80cce014ddaee9fb9b6b/naps/NAP-NEIGHBOR.md#api-surface) leaves radio discovery to the host. A first connection still costs the shell action and confirmation on top of the guest actions, plus any permissions. Reuse a trusted link when available. The study grants no guest a scan command. Discovery of willing opponents before pairing remains unproven.

## Keeping the board playable

The knight gallops in. The skeleton raises a shield the size of a coin, looks at it and ducks. Its helmet spins to a stop. Use this beat in a separate strip for long captures, with Skip in reach. Show the resulting position immediately. Adaptive timings are proposals to test. Reduced motion always takes precedence.

![Untimed capture, local speed preferences and the choice to keep chat off](battle.png)

The two failure examples deliberately differ by one move. On the left the players have agreed on **5.Nxe5** and wait for the second Ready. In the middle the last agreed move is **4...Nc6**. Showing the knight on e5 here would falsely confirm delivery. Direct chat on the right assumes explicit consent for this game.

![Reconnection, an unresolved move, and optional chat](recovery.png)

## Playing through a flight

A Cup puts the next round above the results. Replay puts the conversation beside its move. Prove It offers the position before Black's mistake, with fresh clocks and a choice of sides. The seven-move win remains on record.

![Cup standings, replay and Prove It](flight-cup.png)

![Pass and Play, adjustable computer and provisional one-phone continuation](local.png)

![Compact 240-pixel overview and 984-pixel live board with chat](wide.png)

## Family icon and art sources

The single orange knight keeps the horse's muzzle and base distinct at launcher size. The icon has no text or built-in corner mask. Compare it with the repository's Profile, People, Activity and Podcast references in both appearances.

![Launcher comparison, small sizes and circular crop](family-preview.png)

[Icon master](chessmesh-icon.png) · [Capture keyframe](duel.png) · [Twelve character references](armies.png)

These three PNGs were created for Chessmesh using OpenAI ImageGen. The Classic silhouettes and layouts are original studies using the [family kit](../../../packages/family-kit/README.md). Preserve the ivory and iron silhouettes, the short pawn and the readable horse profiles. Separate the king's cross and queen's crown more distinctly before modelling. Check recognition on both square colours.

**Review boundary.** These are static compositions. The phone frames are 400 × 810. The layout check also covered the compact and wide frames above. At design review there was no running guest or new shell feature. These images cannot serve as proof of play or as Discover screenshots. The [acceptance examples](../brief.md#acceptance-examples) and physical trials are still open.

## Three board styles · 26 December 2026

The approved phone comparison keeps both on-board animation studies. Classic opens on first use. One three-way selector offers Classic, Battle and Battle 3D in game setup, above the live board, in options and on an incoming challenge. The player sees the same legal moves and clocks in each. Each phone keeps its own choice.

Battle draws illustrated pieces with Canvas 2D. Battle 3D uses WebGL 2, with drag to orbit, pinch to zoom and Reset view. Both show movement, impact and recovery on the board. A caption and Skip appear during playback. A view change reveals the committed position immediately. When WebGL is unavailable, show Battle with a short explanation. Retain square labels, keyboard selection and the large square picker. Reduced motion and Instant go directly to the final position.

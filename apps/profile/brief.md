# Profile

**Status** — Design approved. The portable v1 guest is built for an unsigned release handoff.

## First release

Matt wants a portable Nostr Profile napplet that Hypergolic can offer as its default profile viewer. Someone opening it can see their own profile, edit their profile data and edit their relays. The guest must work through standard shell capabilities and contain no Hypergolic-specific behavior.

## Portability rule

Ship one ordinary Napplet artifact for all compatible shells. Use only standard Napplet APIs and intents, including for opening an author's profile. Select optional features by capability availability. Shell identity checks, vendor extensions, shell branding and shell-specific navigation are outside the guest. Bundling and choosing a default profile viewer belong to the host.

Acceptance example: load the same artifact in a reference shell that exposes only the declared standard capabilities. Open the active profile and a linked author's profile, then exercise the supported actions. Repeat with optional upload unavailable and confirm that pasting an image URL remains usable. Record which shell versions actually ran these flows.

## References

Matt prefers the information hierarchy in the supplied Primal mobile profile and edit screens. The Amethyst mobile and nostrich.org desktop screenshots are additional references.

Profile sets the visual reference for the [shared family kit](../../packages/family-kit/README.md). Its move to the kit preserves the original layout, with three approved changes. Edit profile, Manage relays and Share profile use sans-serif headings. The selected Zaps filter uses a raised surface with an accent label, leaving the filled accent for the primary action. Stronger field borders make editable areas easier to identify.

## Working design details

- Give the profile a share action with a copyable public identifier and QR code.
- In the relay editor, explain what each entry does and let the owner review additions, removals and read/write changes before publishing.
- If publishing is declined, keep the edits available and clearly show their unsaved state.
- Open on Notes. Media shows images and videos from the displayed author's public posts. Defer follower counts, badges and account settings for this first cut.

## Agreed acceptance examples

- Opening Profile directly shows the active identity's profile with controls to edit that profile and manage its relays.
- Opening an author link shows the requested person's public profile. Profile and relay editing controls are available only when the displayed author is the active identity.
- On another author's profile, a signed-in user can follow or unfollow them. The control reflects the outcome of the operation. If the shell cannot update follows, the profile and activity remain browsable.
- On either profile, the viewer can read the displayed author's recent original notes below the profile details.
- Notes, Replies, Media and Zaps ship together in v1 on both profile views.
- For both avatar and banner, the owner can choose a photo from their device when the shell supports uploads or paste a hosted image URL. URL entry remains available without upload support.
- The profile editor includes username, display name, bio, website, NIP-05 identifier and Lightning address. NIP-05 and Lightning address are optional. Saving an edit preserves existing metadata the editor does not manage.
- On either profile, Zaps opens on Received and offers a Sent view. Received lists validated public NIP-57 receipts naming the displayed recipient. Sent lists validated receipts attributable to that profile's signed zap requests. The optional sender tag and relay coverage limit discovery. An empty Sent view says “No public sent zaps found.” Viewing either list requires no wallet connection.
- Manage relays edits the active identity's public [NIP-65 relay list](https://github.com/nostr-protocol/nips/blob/master/65.md). The owner can publish a revised kind-10002 list with read, write or both roles. Shell-local connection settings remain in the shell.

## Handoff

Matt approved the [mobile mockup](design/mobile-profile-v1.png) with owner and visitor views and asked for the artifact to be prepared for signing later. The [guest README](README.md) records build commands, capability fallbacks, shell evidence and the signing handoff.

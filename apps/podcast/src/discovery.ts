import { identity, outbox, type NostrEvent, type Subscription } from "@napplet/sdk";
import { bech32, hex } from "@scure/base";
import bundle from "podcast-starter-bundle";
import { type Episode, showInfo } from "./catalog.ts";
import { runtimeHasDomain } from "./domain-availability.ts";
import { fetchStarters } from "./fetch-starters.ts";
import { homeTabs, openingTab, type HomeTab } from "./home.ts";
import { isFirstVisit, isStarted, type LibraryStore } from "./library.ts";
import { loadFollowedNew, loadProfiles, loadShared } from "./shelves.ts";
import type { SharedPost } from "./shared.ts";
import { confirmedHosts, showShareText } from "./show.ts";
import { newestStarters, signedStarterEvent, verifyStarters } from "./starters.ts";
import type { Show } from "./views.ts";

const publisher = __STARTER_PUBLISHER__;
const bundled = verifyStarters(bundle, publisher);

export class Discovery {
  starters: Episode[] = [];
  followedNew: Episode[] = [];
  shared: SharedPost[] = [];
  profiles = new Map<string, {name: string; picture?: string}>();
  homeTab: HomeTab = "explore";
  showAll = false;
  private newRequest = 0;
  private sharedRequest = 0;
  private first = true;
  private selected = false;
  private disposed = false;
  private seen = false;
  private lastVisit = 0;

  constructor(
    private lib: LibraryStore,
    private catalog: Map<string, Episode>,
    private render: () => void,
  ) {}

  start(subs: Subscription[]) {
    const { starters, episodes } = this.lib.data;
    this.first = isFirstVisit(this.lib.data);
    this.lastVisit = this.lib.data.seenNewAt ?? 0;
    const cached = starters && {
      createdAt: starters.createdAt,
      episodes: starters.ids.flatMap(id => episodes[id] ?? []),
    };
    const best = newestStarters([bundled, cached ?? null]);
    this.starters = best?.episodes ?? [];
    for (const ep of this.starters) this.catalog.set(ep.id, ep);
    if (runtimeHasDomain("outbox") && /^[a-f0-9]{64}$/.test(publisher)) {
      void fetchStarters(publisher, best?.createdAt ?? -1).then(async fresh => {
        if (this.disposed || !fresh) return;
        this.starters = fresh.episodes;
        for (const ep of fresh.episodes) this.catalog.set(ep.id, ep);
        this.render();
        await this.lib.change(data => {
          data.starters = { createdAt: fresh.createdAt, ids: fresh.episodes.map(e => e.id) };
          for (const ep of fresh.episodes) data.episodes[ep.id] = ep;
        });
      }).catch(() => { /* Keep the best available list when offline or out of storage. */ });
    }
    if (runtimeHasDomain("identity") && runtimeHasDomain("outbox")) {
      try {
        subs.push(identity.onChanged(() => void this.refreshShared()));
      } catch { /* Some shells only support the initial read. */ }
      void this.refreshShared();
    }
    this.refreshFollowing();
  }

  close() {
    this.disposed = true;
  }

  private tabs() {
    return homeTabs({
      identity: runtimeHasDomain("identity"),
      following: !!Object.keys(this.lib.data.followed).length,
      sharedCount: this.shared.length,
    });
  }

  private update() {
    const tabs = this.tabs();
    const { homeTab } = this.lib.data;
    if (!tabs.includes(this.homeTab) || !this.selected) {
      this.homeTab = this.first ? "explore" : openingTab(tabs, homeTab,
        this.followedNew.some(e => e.published * 1000 > this.lastVisit));
    }
    this.render();
  }

  select(tab: string) {
    const choice = this.tabs().find(t => t === tab);
    if (!choice) return;
    this.selected = true;
    this.homeTab = choice;
    this.render();
    return this.lib.change(data => { data.homeTab = choice; });
  }

  shown() {
    if (this.homeTab !== "new" || this.seen) return;
    this.seen = true;
    void this.lib.change(data => { data.seenNewAt = Date.now(); }).catch(() => {});
  }

  refreshFollowing() {
    const request = ++this.newRequest;
    const following = Object.keys(this.lib.data.followed);
    this.followedNew = this.followedNew.filter(ep => following.includes(ep.showId));
    if (!following.length) {
      if (this.homeTab === "new") this.update();
      return;
    }
    void loadFollowedNew(following, Object.values(this.lib.data.episodes),
      id => isStarted(this.lib.data, id)).then(episodes => {
      if (this.disposed || request !== this.newRequest) return;
      this.followedNew = episodes;
      for (const ep of episodes) this.catalog.set(ep.id, ep);
      this.seen = false;
      this.update();
    }).catch(() => { /* The library and Explore are still usable offline. */ });
  }

  private async refreshShared() {
    const request = ++this.sharedRequest;
    this.shared = [];
    this.profiles.clear();
    if (request > 1) this.update();
    try {
      if (!await identity.getPublicKey() || request !== this.sharedRequest || this.disposed) return;
      const follows = await identity.getFollows();
      if (!follows.length || request !== this.sharedRequest || this.disposed) return;
      const result = await loadShared(follows, Object.values(this.lib.data.episodes));
      if (request !== this.sharedRequest || this.disposed) return;
      this.shared = result.posts;
      this.profiles = result.profiles;
      for (const ep of result.episodes) if (!this.catalog.has(ep.id)) this.catalog.set(ep.id, ep);
      this.update();
    } catch { /* No identity or denied reads leave Shared hidden. */ }
  }
}

function bundledMetadata(author: string) {
  if (!bundled?.episodes.some(ep => ep.showId === "nostr:" + author)) return;
  return bundle.shows.find(e => e.pubkey === author && signedStarterEvent(e, 10154));
}

export function prepareShow(show: Show) {
  const key = show.id.startsWith("nostr:") && show.id.slice(6);
  const fallback = key && bundledMetadata(key);
  if (fallback && !show.description && !show.website && !show.image) {
    const info = showInfo(fallback);
    show.description = info.description;
    show.website = info.website;
    show.image = info.image;
  }
  const npub = key && /^[a-f0-9]{64}$/.test(key)
    ? bech32.encode("npub", bech32.toWords(hex.decode(key))) : undefined;
  show.shareText = showShareText({ ...show, hosts: [] }, npub) ?? undefined;
}

// Host names require a reciprocal NIP-F4 claim. Never put an unverified
// byline on screen while a profile or a replaceable list is still loading.
export async function enrichShow(show: Show, changed: () => void) {
  const author = show.id.slice(6);
  const { events } = await outbox.query([{ kinds: [10154], authors: [author], limit: 1 }], { timeoutMs: 4500 })
    .catch(() => ({ events: [] }));
  const candidates = events.map(row => row.event);
  const fallback = bundledMetadata(author);
  if (fallback) candidates.push(fallback);
  const event = candidates
    .filter(e => e.kind === 10154 && e.pubkey === author)
    .sort((a,b) => b.created_at - a.created_at || a.id.localeCompare(b.id))[0];
  if (!event) return;
  const {hosts, ...info} = showInfo(event);
  Object.assign(show, info);
  prepareShow(show);
  changed();
  if (!hosts.length) return;
  const authors = hosts.slice(0, 32);
  const result = await outbox.query([{ kinds: [10164], authors, limit: authors.length }], { timeoutMs: 4500 });
  if (result.incomplete || result.error) return;
  const claims: NostrEvent[] = result.events.map(row => row.event);
  const confirmed = confirmedHosts({ ...info, hosts: authors }, claims);
  if (!confirmed.length) return;
  const profiles = await loadProfiles(confirmed);
  show.hosts = confirmed.flatMap(id => profiles.get(id)?.name ?? []);
  changed();
}

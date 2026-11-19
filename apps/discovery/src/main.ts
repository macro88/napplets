import './compat.ts';
import {CommunityFeed} from './community-feed.ts';
import {accessCopy} from './access-copy.ts';
import { publicationTimestamp } from './publication-date.ts';
import { matchesSearch, parseProfile, verifySignedEvent, type CatalogEntry, type Category, type Profile, type Publication } from './catalog.ts';
import { accessGlyph, artwork, button, find, glyph, node, screenshot } from './dom.ts';
import { readPinState, type PinStatus, canPin, catalogPaging, availability, canRead, compatibility, connectTheme, openMode, openPublication, query, ready } from './host.ts';
import { ViewMedia } from './media.ts';
import { CatalogPager, RevisionHistory } from './pager.ts';
import { recommendControl } from './recommendations.ts';

function accessList(names: string[]): string {
  if (names.length < 2) return names.join('');
  return names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
}

const catalog = find('catalog');
// This template is static. Signed strings and relay results are rendered through text nodes only.
catalog.innerHTML = `
  <section id="listing">
    <header class="directory-heading">
      <button type="button" id="search-back" class="back" hidden>Discover</button>
      <p id="eyebrow" class="sr-only">Napplet directory</p>
      <h1 id="heading" tabindex="-1">Discover</h1>
    </header>
    <div id="browse-controls" class="browse-controls">
      <form id="search-form" class="search" role="search">
        <label for="query" class="sr-only">Search Napplets</label>
        <span id="search-icon"></span>
        <input type="search" id="query" placeholder="Search Napplets" maxlength="200" enterkeyhint="search">
        <button type="button" id="clear" class="clear" aria-label="Clear search" hidden></button>
      </form>
    </div>
    <div class="browse-filters">
        <div id="categories" class="categories" role="group" aria-label="Categories"></div>
        <label class="filter">
          <span class="sr-only">Compatibility</span>
          <select id="compatibility">
            <option value="all">All states</option>
            <option value="available">Requirements available</option>
          </select>
          <span id="filter-icon"></span>
        </label>
    </div>
    <section id="community-recommendation" class="community-card" aria-label="Community recommendations" hidden></section>
    <section class="feed" aria-labelledby="feed-heading">
      <div class="feed-heading-row">
        <h2 id="feed-heading" tabindex="-1">Recently published</h2>
        <p id="scope" class="scope" hidden></p>
      </div>
      <p id="result-status" class="sr-only" role="status"></p>
      <div id="row-open-announcement" role="status" aria-atomic="true">
        <div id="row-open-status" class="feedback" hidden></div>
      </div>
      <p id="notice" class="notice" role="status"></p>
      <ol id="results" class="results" role="list"></ol>
      <div id="empty" class="empty" hidden></div>
      <div class="feed-actions">
        <button type="button" id="more" class="secondary" hidden>Load more</button>
        <button type="button" id="refresh" class="quiet" hidden>Refresh</button>
      </div>
      <footer class="coverage" id="coverage" hidden></footer>
    </section>
  </section>
  <section id="detail" hidden></section>
  <p id="opening-status" class="sr-only" role="status" aria-atomic="true"></p>`;

const listing = find('listing'), detail = find('detail'), heading = find('heading');
const search = find<HTMLInputElement>('query'), back = find<HTMLButtonElement>('search-back');
const clear = find<HTMLButtonElement>('clear'), filter = find<HTMLSelectElement>('compatibility');
const browseControls = find('browse-controls'), feedHeading = find('feed-heading');
const results = find<HTMLOListElement>('results'), more = find<HTMLButtonElement>('more');
const refresh = find<HTMLButtonElement>('refresh'), scope = find('scope');
const notice = find('notice'), empty = find('empty'), coverage = find('coverage');
const rowOpenStatus = find('row-open-status');
const rowOpenAnnouncement = find('row-open-announcement');
const openingStatus = find('opening-status');
const categories: ('All' | Category)[] = ['All', 'Games', 'Tools', 'Creative'];
const profiles = new Map<string, Profile>();
const attemptedProfiles = new Set<string>();
const history = new RevisionHistory();
const blockedVersions = new Set<string>();
let selectedCategory: (typeof categories)[number] = 'All';
let homeFilters: { category: 'All' | Category; filter: string; scroll: number } | undefined;
let selected: CatalogEntry | undefined;
let detailBack: { scroll: number; focus: HTMLElement } | undefined;
let pager: CatalogPager | undefined;
let retryReset: CatalogPager | undefined;
let listMedia = new ViewMedia(), detailMedia = new ViewMedia();
let loading = true, relayAccess = false, readFailed = false, stale = false, profilePending = false;
let openPending: string | undefined;
let pinPending = false;
let unpinPending = false;
const pinStates = new Map<string, PinStatus>();
const pinReads = new Map<string, Promise<PinStatus>>();
const pinRetried = new Set<string>();
const pinRetryTimers = new Map<string, number>();
const pinTargets = new WeakMap<Element, Publication>();
const pinRefreshTargets = new WeakSet<Element>();
const pinObserver = new IntersectionObserver(entries => {
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    pinObserver.unobserve(entry.target);
    const app = pinTargets.get(entry.target);
    if (app) checkPin(app, pinRefreshTargets.delete(entry.target));
  }
});
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  pinObserver.disconnect();
  clearPinRetries();
  pinReads.clear();
});
let rowFeedbackContext = 0;
let rowFeedbackVersion: string | undefined;
let visibleEntries: CatalogEntry[] = [];
let restoringFeed = false;
const community = new CommunityFeed(find('community-recommendation'), query, (publication, control) => {
  const entry = pager?.entries.find(item => item.publication.address === publication.address);
  if (entry) showDetail(entry, control);
}, () => !restoringFeed && !selected && !homeFilters && window.scrollY < 8 &&
  !results.contains(document.activeElement) && !find('community-recommendation').contains(document.activeElement));
window.addEventListener('pagehide', event => {if (!event.persisted) community.close();});

back.prepend(glyph('back'));
clear.append(glyph('close'));
find('search-icon').append(glyph('search'));
find('filter-icon').append(glyph('filter'));
for (const category of categories) {
  const control = button(category, 'category', () => { selectedCategory = category; updateResults(); });
  control.dataset.category = category;
  find('categories').append(control);
}

function focus(element: HTMLElement): void {
  element.focus({ preventScroll: true });
}

function enterSearch(): void {
  if (homeFilters) return;
  homeFilters = { category: selectedCategory, filter: filter.value, scroll: window.scrollY };
  heading.textContent = 'Search results';
  find('eyebrow').textContent = 'Search results';
  back.hidden = false;
  listing.classList.add('search-mode');
}

function leaveSearch(): void {
  if (!homeFilters) return;
  clearRowFeedback();
  const previous = homeFilters;
  homeFilters = undefined;
  selectedCategory = previous.category;
  filter.value = previous.filter;
  search.value = '';
  heading.textContent = 'Discover';
  find('eyebrow').textContent = 'Napplet directory';
  back.hidden = true;
  listing.classList.remove('search-mode');
  restoringFeed = true;
  renderList();
  window.scrollTo(0, previous.scroll);
  focus(search);
  restoringFeed = false;
  community.present();
}

function clearRowFeedback(): void {
  rowFeedbackContext += 1;
  rowFeedbackVersion = undefined;
  rowOpenStatus.replaceChildren();
  rowOpenStatus.hidden = true;
}

function placeRowFeedback(): void {
  const control = rowFeedbackVersion ? results.querySelector(`[data-open-version="${rowFeedbackVersion}"]`) : null;
  const row = control?.closest('.row');
  if (row) row.append(rowOpenAnnouncement);
  else results.before(rowOpenAnnouncement);
}

function updateResults(): void {
  clearRowFeedback();
  renderList();
  const headingTop = feedHeading.getBoundingClientRect().top;
  const controlsBottom = browseControls.getBoundingClientRect().bottom;
  if (headingTop < controlsBottom) window.scrollBy(0, headingTop - controlsBottom);
}

search.addEventListener('input', () => { if (search.value.trim()) enterSearch(); updateResults(); });
clear.addEventListener('click', () => { search.value = ''; updateResults(); focus(search); });
back.addEventListener('click', leaveSearch);
filter.addEventListener('change', updateResults);
find('search-form').addEventListener('submit', event => {
  event.preventDefault();
  enterSearch();
  updateResults();
  focus(feedHeading);
});
more.addEventListener('click', () => { clearRowFeedback(); void load(false); });
refresh.addEventListener('click', () => { clearRowFeedback(); void load(true); });

function publisherLabel(app: Publication): string {
  return profiles.get(app.publisher)?.name || `${app.npub.slice(0, 12)}…${app.npub.slice(-4)}`;
}

function updateRowPublishers(): void {
  const byPublisher = new Map(visibleEntries.map(({publication}) => [publication.publisher, publication]));
  for (const label of results.querySelectorAll<HTMLElement>('[data-publisher]')) {
    const app = byPublisher.get(label.dataset.publisher!);
    if (!app) continue;
    const text = 'by ' + publisherLabel(app);
    if (label.textContent !== text) label.textContent = text;
  }
}

function publicationAge(timestamp: number): string {
  const seconds = Math.max(0, Math.floor(Date.now() / 1000) - timestamp);
  if (seconds < 60) return 'just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  const days = Math.floor(seconds / 86400);
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function listRow(entry: CatalogEntry): HTMLLIElement {
  const app = entry.publication;
  const row = node('li', 'row');
  const cell = node('div', 'row-cell');
  const info = button('', 'row-info', event => showDetail(entry, event.currentTarget as HTMLElement));
  info.setAttribute('aria-label', `Details for ${app.title}`);
  info.dataset.row = app.address;
  const summary = node('span', 'row-summary');
  summary.append(node('strong', 'row-title', app.title));
  const metadata = node('span', 'row-metadata');
  const publisher = node('span', 'row-publisher', 'by ' + publisherLabel(app));
  publisher.dataset.publisher = app.publisher;
  publisher.title = app.npub;
  const date = publicationTimestamp(app.signed.event.created_at);
  const age = node('time', 'row-age', publicationAge(app.signed.event.created_at));
  if (date) {age.dateTime = date.iso; age.setAttribute('aria-label', 'Updated ' + date.label);}
  metadata.append(publisher, age);
  summary.append(metadata);
  if (app.description) summary.append(node('span', 'row-description', app.description));
  else summary.append(node('span', 'row-description', 'No description provided'));
  info.append(artwork(app, listMedia), summary);
  cell.append(info);
  if (openMode(entry) === 'direct' && !stale) {
    const open = openButton(entry, 'row', rowOpenStatus);
    open.dataset.open = app.address;
    if (canPin() && !blockedVersions.has(app.signed.event.id)) {
      const pin = openButton(entry, 'row', rowOpenStatus, true);
      pin.dataset.open = app.address; cell.append(pin);
    }
    cell.append(open);
  }
  row.append(cell);
  return row;
}

function renderList(): void {
  const active = document.activeElement as HTMLElement | null;
  const prior = active?.dataset.row ?? active?.dataset.open;
  const wasOpen = Boolean(active?.dataset.open);
  const wasPin = active?.dataset.pin === 'true';
  const needle = search.value.trim();
  for (const tab of find('categories').querySelectorAll('button')) {
    tab.setAttribute('aria-pressed', String(tab.dataset.category === selectedCategory));
  }
  clear.hidden = !search.value;
  filter.dataset.active = filter.value;
  feedHeading.textContent = homeFilters ? needle ? `Results for “${needle}”` : 'Search results' : 'Recently published';
  scope.hidden = !homeFilters;
  scope.textContent = 'Search covers loaded publications and fetched publisher profiles.';
  visibleEntries = (pager?.entries ?? []).filter(({ publication }) =>
    (selectedCategory === 'All' || publication.categories.includes(selectedCategory)) &&
    (filter.value === 'all' || compatibility(publication).requirementsAvailable) &&
    matchesSearch(publication, needle, profiles.get(publication.publisher)));
  listMedia.clearTargets();
  for (const control of results.querySelectorAll('[data-pin="true"]')) pinObserver.unobserve(control);
  results.replaceChildren(...visibleEntries.map(entry => listRow(entry)));
  placeRowFeedback();
  if (prior && !listing.hidden) {
    const controls = results.querySelectorAll<HTMLButtonElement>(wasOpen ? '[data-open]' : '[data-row]');
    const replacement = [...controls].find(control => (wasOpen ? control.dataset.open : control.dataset.row) === prior && (!wasOpen || (control.dataset.pin === 'true') === wasPin));
    if (replacement) focus(replacement);
    else focus(feedHeading);
  }
  const count = visibleEntries.length;
  const resultStatus = find('result-status');
  const resultMessage = `${count} matching publication${count === 1 ? '' : 's'} in loaded results.`;
  if (!loading && resultStatus.textContent !== resultMessage) resultStatus.textContent = resultMessage;
  notice.textContent = loading ? pager?.entries.length ? 'Checking the relays…' : 'Reading signed publications…'
    : !relayAccess ? 'Directory access is unavailable. This Napplet needs relay access from the shell.'
    : readFailed ? stale ? 'Showing saved results from this session. The relays could not refresh the directory.'
      : pager ? 'Could not load older publications. Your loaded results are still available.'
        : 'The directory could not load. The Network relays did not return a usable response.'
    : pager?.gap ? 'Some publications share a timestamp. Relay limits left a gap in the results.'
      : pager?.partial ? pager.done
      ? 'Some Network relay pages remain unavailable. Refresh to try again.'
      : 'Some relays unavailable. Load more to retry their pages.'
      : pager?.withheld ? 'Some relays returned older versions of releases seen in this session.'
        : pager?.skipped || pager?.reduced ? 'Relay limits or validation may have left out some publications.' : '';
  notice.hidden = !notice.textContent;
  empty.hidden = !relayAccess || loading || (readFailed && !pager) || Boolean(count);
  empty.replaceChildren();
  if (!empty.hidden) {
    if (needle || selectedCategory !== 'All' || filter.value !== 'all') {
      empty.append(node('p', '', filter.value !== 'all' ? 'No loaded results meet this compatibility filter.' : 'No matches in the loaded results.'),
        button('Clear filters', 'secondary', () => {
          search.value = '';
          selectedCategory = 'All';
          filter.value = 'all';
          updateResults();
          focus(search);
        }));
    } else {
      empty.append(node('p', '', pager?.done ? 'No eligible named Napplets in the queried window.' : 'No eligible Napplets on this page.'));
    }
  }
  more.hidden = !pager || pager.done || stale;
  more.setAttribute('aria-disabled', String(loading));
  more.textContent = readFailed && !stale ? 'Retry older publications' : 'Load more';
  refresh.hidden = !relayAccess || !pager && !readFailed;
  refresh.setAttribute('aria-disabled', String(loading));
  refresh.textContent = readFailed && (!pager || stale) ? 'Retry' : 'Refresh';
  coverage.hidden = !pager;
  coverage.textContent = pager
    ? `${pager.entries.length} verified publication${pager.entries.length === 1 ? '' : 's'} · Reachable Network relays · ${pager.pagesChecked} page${pager.pagesChecked === 1 ? '' : 's'} checked${pager.bounded ? ' · Directory limit reached' : ''}`
    : '';
  community.setVisible(!homeFilters && selectedCategory === 'All' && filter.value === 'all');
  void enrich();
}

async function load(reset: boolean): Promise<void> {
  if (loading || !canRead()) return;
  if (reset) {refreshPins(); community.reset();}
  const next = reset || !pager ? retryReset ?? new CatalogPager(query, undefined, history, catalogPaging()) : pager;
  loading = true;
  readFailed = false;
  renderList();
  try {
    await next.more();
    pager = next;
    retryReset = undefined;
    stale = false;
  } catch {
    readFailed = true;
    if (reset || !pager) retryReset = retryReset === next ? undefined : next;
    if (reset && pager?.entries.length) stale = true;
  } finally {
    loading = false;
    renderList();
    if (!readFailed && pager) void community.update(pager.entries.map(entry => entry.publication));
  }
}

async function enrich(): Promise<void> {
  if (!relayAccess || loading || profilePending || attemptedProfiles.size >= 48) return;
  const candidates = [
    ...(selected ? [selected] : []),
    ...visibleEntries.slice(0, 12),
    ...(homeFilters && search.value.trim() ? pager?.entries.slice(0, 24) ?? [] : []),
  ].map(({ publication }) => publication.publisher);
  const authors = [...new Set(candidates)].filter(author => !attemptedProfiles.has(author)).slice(0, Math.min(4, 48 - attemptedProfiles.size));
  if (!authors.length) return;
  authors.forEach(author => attemptedProfiles.add(author));
  profilePending = true;
  try {
    const now = Math.floor(Date.now() / 1000);
    const response = await query(authors.map(author => ({ kinds: [0], authors: [author], until: now, limit: 2 })));
    if (!Array.isArray(response) || response.length > 32) return;
    let changed = false;
    for (const row of response) {
      const verified = verifySignedEvent(row?.event, { kinds: [0], authors, until: now }, now);
      if (!verified) continue;
      const profile = parseProfile(verified);
      if (!profile) continue;
      const author = verified.event.pubkey;
      const current = profiles.get(author);
      if (!current || current.timestamp < profile.timestamp ||
        (current.timestamp === profile.timestamp && profile.eventId < current.eventId)) {
        profiles.set(author, profile);
        changed = true;
      }
    }
    if (changed) {
      updatePublisher();
      updateRowPublishers();
      if (homeFilters && search.value.trim()) renderList();
    }
  } catch {
    // Missing or unavailable profile data does not obscure the signing key.
  } finally {
    profilePending = false;
    if (!loading) queueMicrotask(() => void enrich());
  }
}

function detailSection(title: string): HTMLElement {
  const section = node('section', 'detail-section');
  section.append(node('h2', '', title));
  return section;
}

function capabilities(section: HTMLElement, label: string, names: string[]): void {
  if (!names.length) return;
  section.append(node('h3', 'cap-group', label));
  const list = node('ul', 'capabilities');
  list.setAttribute('role', 'list');
  for (const name of names) {
    const supported = availability(name);
    const {name:title,description} = accessCopy(name,supported.status === 'unavailable');
    const row = node('li', 'cap-row');
    row.dataset.availability = supported.status;
    row.dataset.requirement = label.toLowerCase();
    const icon = node('span', 'cap-icon');
    icon.append(accessGlyph(name));
    const copy = node('div');
    copy.append(node('strong', '', title), node('p', 'muted', description));
    if (supported.status !== 'available') {
      copy.append(node('p', 'cap-state', supported.status === 'unavailable' ? 'Unavailable on this shell' + (supported.detail ? ': ' + supported.detail : '') : 'Availability unknown'));
    }
    row.append(icon, copy);
    list.append(row);
  }
  section.append(list);
}

function reference(label: string, value: string): HTMLElement {
  const field = node('div', 'reference');
  field.append(node('span', 'muted', label), node('code', '', value));
  return field;
}

function updatePublisher(): void {
  if (!selected) return;
  const profile = profiles.get(selected.publication.publisher);
  const publisher = find('publisher-name');
  publisher.textContent = profile?.name || `${selected.publication.npub.slice(0, 16)}…${selected.publication.npub.slice(-8)}`;
  const about = find('publisher-about');
  about.textContent = profile?.about || (profile?.name ? '' : 'No verified publisher profile is available.');
  about.hidden = !about.textContent;
}

function settingsInstructions(): HTMLElement {
  const instructions = node('p', 'settings-instructions',
    'Select the publication address below, then go to Hypergolic Settings → Open a napplet. Paste the address and choose Verify and open. Settings looks up the latest eligible release, which may differ from this one.');
  return instructions;
}

function showDetail(entry: CatalogEntry, returnFocus: HTMLElement): void {
  if (openPending) return;
  clearRowFeedback();
  detailBack = { scroll: window.scrollY, focus: returnFocus };
  selected = entry;
  listing.hidden = true;
  detail.hidden = false;
  listMedia.close();
  listMedia = new ViewMedia();
  renderDetail();
  window.scrollTo(0, 0);
  focus(find('detail-heading'));
  void enrich();
}

function closeDetail(): void {
  if (!detailBack || openPending) return;
  const previous = detailBack;
  selected = detailBack = undefined;
  detailMedia.close();
  detailMedia = new ViewMedia();
  detail.replaceChildren();
  detail.hidden = true;
  listing.hidden = false;
  const returnKey = previous.focus.dataset.row;
  const returnCommunity = previous.focus.dataset.communityApp;
  restoringFeed = true;
  renderList();
  window.scrollTo(0, previous.scroll);
  const restored = [...results.querySelectorAll<HTMLElement>('[data-row]')].find(control => control.dataset.row === returnKey);
  focus((returnCommunity ? community.returnTarget(returnCommunity) : restored) ?? heading);
  restoringFeed = false;
}

function renderDetail(): void {
  if (!selected) return;
  const entry = selected;
  const app = entry.publication;
  const state = compatibility(app);
  const header = node('header');
  const goBack = button(homeFilters ? 'Search results' : 'Discover', 'back', closeDetail);
  goBack.prepend(glyph('back'));
  goBack.setAttribute('aria-label', homeFilters ? 'Back to search results' : 'Back to Discover');
  const title = node('h1', 'app-name', app.title);
  title.id = 'detail-heading';
  title.tabIndex = -1;
  header.append(goBack);

  const identity = node('div', 'identity');
  const names = node('div');
  names.append(title);
  identity.append(artwork(app, detailMedia, true), names);

  const actions = node('div', 'detail-actions');
  const announcement = node('div');
  announcement.setAttribute('role', 'status');
  announcement.setAttribute('aria-atomic', 'true');
  const feedback = node('div', 'feedback');
  feedback.hidden = true;
  announcement.append(feedback);
  const mode = openMode(entry);
  let label = state.label, explanation = state.detail;
  if (entry.conflict) {
    label = 'Conflicting releases';
    explanation = 'This publisher signed different releases at the same timestamp. Open is unavailable until the conflict is resolved.';
  } else if (mode === 'direct' && !stale && !blockedVersions.has(app.signed.event.id)) {
    actions.append(openButton(entry, 'detail', feedback));
    if (canPin()) {checkPin(app, true); actions.append(openButton(entry, 'detail', feedback, true));}
  } else if (mode === 'settings' && !stale) {
    const manual = button('Open via Settings', 'primary detail-open', () => {
      manualInstructions.hidden = false;
      manual.setAttribute('aria-expanded', 'true');
      find<HTMLDetailsElement>('publication-reference').open = true;
    });
    manual.setAttribute('aria-expanded', 'false');
    manual.setAttribute('aria-controls', 'manual-open');
    actions.append(manual);
  } else if (mode === 'unknown') {
    explanation += ' This shell does not offer opening from the directory.';
  } else if (stale) {
    explanation = 'Refresh the directory before opening a saved release.';
  }
  const manualInstructions = settingsInstructions();
  manualInstructions.id = 'manual-open';
  manualInstructions.hidden = true;
  const stateText = node('p', `compat-state ${entry.conflict ? 'warn' : state.tone}`, label);
  actions.append(announcement, manualInstructions);
  const compatibilityNote = node('div', 'detail-compatibility');
  if (entry.conflict || stale || mode === 'blocked' || mode === 'unknown') compatibilityNote.append(stateText, node('p', 'compat-detail', explanation));

  const preview = node('div', 'detail-art');
  screenshot(preview, app.screenshots[0], detailMedia, false);
  const about = node('div', 'detail-intro');
  about.append(node('p', 'description', app.description || 'The publisher did not provide a description.'));
  const timestamp = publicationTimestamp(app.signed.event.created_at);
  if (timestamp) {
    const updated = node('time', 'publication-date', `Updated ${timestamp.label}`);
    updated.dateTime = timestamp.iso;
    about.append(updated);
  }
  const recommendation = recommendControl(app);
  if (recommendation) about.append(recommendation);

  const publisher = node('div', 'detail-publisher');
  const profile = node('details', 'publisher');
  const summary = node('summary');
  const profileLabel = node('span');
  profileLabel.id = 'publisher-name';
  summary.append(glyph('profile'), profileLabel, glyph('chevron'));
  const profileAbout = node('p', 'description');
  profileAbout.id = 'publisher-about';
  profile.append(summary, profileAbout, reference('Signing key', app.npub));
  publisher.append(profile);
  names.append(publisher);

  const caps = detailSection('Access');
  const accessName = (name: string) => name === 'outbox' ? 'Nostr relays' : accessCopy(name, false).name;
  const requiredNames = [...new Set(app.required.map(accessName))];
  caps.append(node('p', 'access-summary', requiredNames.length ? `Uses ${accessList(requiredNames)}.` : 'No required access declared.'));
  for (const [kind, domains] of [['Required', app.required], ['Optional', app.optional]] as const) {
    const missing = domains.filter(name => availability(name).status === 'unavailable');
    const unknown = domains.filter(name => availability(name).status === 'unknown');
    if (missing.length) caps.append(node('p', 'access-consequence', `${accessList([...new Set(missing.map(accessName))])} unavailable${kind === 'Required' ? '; related features will not work' : ''}.`));
    if (unknown.length) caps.append(node('p', 'access-consequence', `${accessList([...new Set(unknown.map(accessName))])}: availability unknown.`));
  }
  const accessDetails = node('details', 'access-details');
  const accessHeading = node('summary', '', 'Access details');
  accessHeading.append(glyph('down'));
  accessDetails.append(accessHeading);
  capabilities(accessDetails, 'Required', app.required);
  capabilities(accessDetails, 'Optional', app.optional);
  if (app.optional.length) accessDetails.append(node('p', 'muted', 'Opening grants available optional access too.'));
  if (app.required.length || app.optional.length) caps.append(accessDetails);

  const publication = node('details', 'publication');
  publication.id = 'publication-reference';
  const referenceTitle = node('summary', '', 'Publication details');
  referenceTitle.append(glyph('down'));
  publication.append(referenceTitle, reference('Publication address', app.address), reference('Signed event ID', app.signed.event.id), reference('Format', app.format), reference('Artifact hash', app.artifactHash));
  if (app.categories.length) publication.append(reference('Categories', app.categories.join(' · ')));
  for (const control of detail.querySelectorAll('[data-pin="true"]')) pinObserver.unobserve(control);
  detail.replaceChildren(header, identity, about, preview, caps, compatibilityNote, publication, actions);
  updatePublisher();
}

const openFailureMessages = {
  'lookup-unavailable': 'Hypergolic could not complete its relay lookup. Try again.',
  'download-unavailable': 'Hypergolic could not download this release from its published servers. Try again.',
  'hash-mismatch': 'The downloaded file did not match the signed release.',
  'invalid-html': 'The signed release did not meet Hypergolic’s napplet HTML requirements.',
  'stage-unavailable': 'Hypergolic could not prepare this verified release. Try again.',
  'workspace-full': 'Your workspace is full. Close a napplet and try again.',
};

function openButton(entry: CatalogEntry, placement: 'row' | 'detail', feedback: HTMLElement, pin = false): HTMLButtonElement {
  const control = button('', `${pin ? 'quiet' : 'primary'} ${placement}-open open-action`, event =>
    void requestOpen(entry, event.currentTarget as HTMLButtonElement, feedback, pin));
  control.dataset.openVersion = entry.publication.signed.event.id;
  control.dataset.openTitle = entry.publication.title;
  control.dataset.openLabel = pin ? (placement === 'row' ? 'Pin' : 'Pin to Home') : (placement === 'row' ? 'Open' : 'Open Napplet');
  control.dataset.pin = String(pin);
  const spinner = node('span', 'open-spinner');
  spinner.setAttribute('aria-hidden', 'true');
  control.append(spinner);
  if (pin) control.append(glyph('bookmark'));
  control.append(node('span', 'open-label'));
  updateOpenControl(control);
  if (pin) {pinTargets.set(control, entry.publication); pinObserver.observe(control);}
  return control;
}

function updateOpenControl(control: HTMLButtonElement): void {
  const version = control.dataset.openVersion!;
  const title = control.dataset.openTitle;
  const pin = control.dataset.pin === 'true';
  const pinned = pinStates.get(version) === 'pinned';
  const checking = pin && !pinStates.has(version);
  const pending = openPending === version && pin === pinPending;
  const progressLabel = pin ? unpinPending ? 'Unpinning' : 'Pinning' : 'Opening';
  control.toggleAttribute('data-opening', pending || checking);
  control.toggleAttribute('data-pinned', pin && pinned);
  if (pending || checking) control.setAttribute('aria-busy', 'true');
  else control.removeAttribute('aria-busy');
  if (openPending || checking || blockedVersions.has(version)) control.setAttribute('aria-disabled', 'true');
  else control.removeAttribute('aria-disabled');
  const label = pin ? pinned ? 'Unpin' : 'Pin' : control.dataset.openLabel!;
  const unavailable = pin && pinStates.get(version) === 'unavailable';
  const accessible = pin ? `${label} ${title}${pinned ? ' from' : ' to'} Home` : label === 'Open' ? `Open ${title}` : label;
  control.setAttribute('aria-label', pending ? `${progressLabel} ${title}…` : checking ? `Checking pin for ${title}…` : unavailable ? `Check pin status for ${title}` : accessible);
  if (pin && ['pinned', 'unpinned'].includes(pinStates.get(version) ?? '')) control.setAttribute('aria-pressed', String(pinned));
  else control.removeAttribute('aria-pressed');
  const text = unavailable ? 'Check pin' : pin ? label : pending ? `${progressLabel}…` : 'Open';
  const caption = control.querySelector('.open-label')!;
  if (caption.textContent !== text) caption.textContent = text;
}

function checkPin(app: Publication, refresh = false): void {
  const version = app.signed.event.id;
  if (!canPin() || openPending === version || pinReads.has(version) || !refresh && pinStates.has(version)) return;
  const read = readPinState(app);
  pinReads.set(version, read);
  updateOpenControls();
  void read.then(status => {
    if (pinReads.get(version) !== read) return;
    if (status === 'unavailable' && retryVisiblePin(app, read)) {updateOpenControls(); return;}
    pinReads.delete(version);
    pinStates.set(version, status);
    updateOpenControls();
  });
}

function pinVisible(version: string): boolean {
  return [...document.querySelectorAll(`[data-pin="true"][data-open-version="${version}"]`)].some(control => {
    const rect = control.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.bottom > 0 && rect.top < innerHeight && rect.right > 0 && rect.left < innerWidth;
  });
}

function retryVisiblePin(app: Publication, read: Promise<PinStatus>): boolean {
  const version = app.signed.event.id;
  if (pinRetried.has(version) || document.hidden || !pinVisible(version)) return false;
  pinRetried.add(version);
  pinRetryTimers.set(version, window.setTimeout(() => {
    pinRetryTimers.delete(version);
    if (pinReads.get(version) !== read) return;
    pinReads.delete(version);
    if (!document.hidden && pinVisible(version)) checkPin(app, true);
    else {pinStates.set(version, 'unavailable'); updateOpenControls();}
  }, 300));
  return true;
}

function clearPinRetries(): void {
  for (const timer of pinRetryTimers.values()) clearTimeout(timer);
  pinRetryTimers.clear();
}

function refreshPins(preserveConfirmed = false): void {
  if (!preserveConfirmed) {pinStates.clear(); pinReads.clear(); clearPinRetries(); pinRetried.clear();}
  for (const control of document.querySelectorAll('[data-pin="true"]')) {
    pinRefreshTargets.add(control);
    pinObserver.observe(control);
  }
  updateOpenControls();
}
// Entering the iframe can focus it between pointerdown and click. Revalidation
// keeps confirmed controls actionable while the native owner checks current state.
window.addEventListener('focus', () => refreshPins(true));
window.addEventListener('pageshow', event => {if (event.persisted) refreshPins(true);});
document.addEventListener('visibilitychange', () => {if (!document.hidden) refreshPins(true);});

function updateOpenControls(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-open-version]').forEach(updateOpenControl);
}

async function requestOpen(entry: CatalogEntry, control: HTMLButtonElement, feedback: HTMLElement, pin = false): Promise<void> {
  const version = entry.publication.signed.event.id;
  if (openPending || blockedVersions.has(version) || stale || openMode(entry) !== 'direct') return;
  if (pin && (!pinStates.has(version) || pinStates.get(version) === 'unavailable')) {checkPin(entry.publication, true); return;}
  const removing = pin && pinStates.get(version) === 'pinned';
  openPending = version;
  pinPending = pin;
  unpinPending = removing;
  if (pin) {
    pinReads.delete(version);
    clearTimeout(pinRetryTimers.get(version));
    pinRetryTimers.delete(version);
  }
  const context = feedback === rowOpenStatus ? rowFeedbackContext : undefined;
  const currentFeedback = () => context === undefined || context === rowFeedbackContext;
  if (context !== undefined) {
    rowFeedbackVersion = version;
    placeRowFeedback();
  }
  feedback.hidden = true;
  feedback.replaceChildren();
  focus(control);
  updateOpenControls();
  openingStatus.textContent = `${pin ? removing ? 'Unpinning' : 'Pinning' : 'Opening'} ${entry.publication.title}…`;
  const { status, reason } = await openPublication(entry.publication, pin ? removing ? 'unpin' : 'pin' : 'open').then(result => {
    if (pin) pinStates.set(version, result.status === 'pinned' || result.status === 'unpinned' ? result.status : 'unavailable');
    if (result.status === 'refresh-required' || result.status === 'conflict') blockedVersions.add(version);
    return result;
  }).finally(() => {
    openPending = undefined;
    openingStatus.textContent = '';
    if (pin) checkPin(entry.publication, true);
    updateOpenControls();
  });
  if (!currentFeedback()) return;
  const messages = {
    pinned: 'Pinned to Home.',
    unpinned: 'Unpinned from Home.',
    opened: 'Opened in Hypergolic.',
    busy: 'Hypergolic is handling another open request. Try again when it finishes.',
    cancelled: pin ? removing ? 'Unpinning cancelled.' : 'Pinning cancelled.' : 'Opening cancelled.',
    rejected: pin ? removing ? 'Unpinning was declined in Hypergolic.' : 'Pinning was declined in Hypergolic.' : 'Opening was declined in Hypergolic.',
    'not-found': 'Hypergolic could not find this release on its configured relays. Refresh the directory and try again.',
    unsupported: 'Hypergolic could not open this publication with its current support profile.',
    conflict: 'Hypergolic found conflicting revisions. Refresh the directory or check the saved Napplet for an update.',
    'refresh-required': 'The release changed. Refresh the directory and review the new details before opening.',
    failed: 'Hypergolic could not verify or load this release. Try again.',
    unavailable: 'Opening from the directory is unavailable in this session.',
  };
  feedback.hidden = false;
  feedback.textContent = reason ? openFailureMessages[reason] : messages[status];
  if (blockedVersions.has(version)) {
    feedback.append(button('Refresh directory', 'quiet', async () => {
      if (loading) return;
      const focusTarget = feedback.querySelector('button');
      focusTarget?.setAttribute('aria-disabled', 'true');
      await load(true);
      if (!currentFeedback()) return;
      if (readFailed) {
        feedback.textContent = 'Could not refresh the directory. Try refreshing from the list.';
        return;
      }
      if (selected) {
        const updated = pager?.entries.find(item => item.publication.address === entry.publication.address);
        if (updated && updated.publication.signed.event.id !== version) {
          selected = updated;
          detailMedia.close();
          detailMedia = new ViewMedia();
          renderDetail();
          window.scrollTo(0, 0);
          focus(find('detail-heading'));
        } else {
          feedback.textContent = 'The selected release is still unavailable. Look further back in the refreshed directory.';
        }
      } else {
        feedback.textContent = 'Directory refreshed. Review the listing before trying again.';
        focus(find('feed-heading'));
      }
    }));
    return;
  }
  if (status === 'unavailable' && !reason && selected === entry && compatibility(entry.publication).requirementsAvailable) {
    feedback.append(settingsInstructions());
    find<HTMLDetailsElement>('publication-reference').open = true;
  }
}

window.addEventListener('pagehide', event => {
  if (!event.persisted) {
    listMedia.close();
    detailMedia.close();
  }
});

void connectTheme();
void ready().then(available => {
  relayAccess = available;
  loading = false;
  if (available) void load(true);
  else renderList();
});

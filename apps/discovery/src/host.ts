import { relay, themeGet, themeOnChanged, type Theme } from '@napplet/sdk';
import type { CatalogEntry, ManifestFormat, Publication } from './catalog.ts';
import type { CatalogPageQuery } from './pager.ts';

export type PinStatus = 'pinned' | 'unpinned' | 'unavailable';
type OpenStatus = 'unpinned' | 'pinned' | 'opened' | 'busy' | 'cancelled' | 'rejected' | 'not-found' | 'unsupported' |
  'conflict' | 'refresh-required' | 'failed' | 'unavailable';
const openStatuses = new Set<OpenStatus>([
  'unpinned', 'pinned', 'opened', 'busy', 'cancelled', 'rejected', 'not-found', 'unsupported',
  'conflict', 'refresh-required', 'failed', 'unavailable',
]);
const openFailureReasons = ['lookup-unavailable', 'download-unavailable', 'hash-mismatch', 'invalid-html',
  'stage-unavailable', 'workspace-full'] as const;
type OpenFailureReason = typeof openFailureReasons[number];
type OpenResult = { status: OpenStatus; reason?: OpenFailureReason };
type Availability = 'available' | 'unavailable' | 'unknown';
type Domain = { domain: string; status: Availability; detail?: string };
type SupportReport = {
  schemaVersion: 2;
  scope: 'published-napplets';
  shell: 'Hypergolic';
  profile: string;
  domains: Domain[];
  namedManifestFormats?: ManifestFormat[];
};
type OpenApi = { version: 1; pinState?(address: string, expectedEventId: string): Promise<{status: PinStatus}>;
  unpin?(address: string, expectedEventId: string): Promise<OpenResult>; pin?(address: string, expectedEventId: string): Promise<OpenResult>; open(address: string, expectedEventId: string): Promise<OpenResult> };
const surface = window as Window & {
  napplet?: {
    shell?: { ready(): Promise<void> };
    relay?: object;
    resource?: object;
  };
  hypergolicSupportReport?: SupportReport;
  hypergolic?: { publishedOpen?: OpenApi; catalogPage?: {version: 1; read: CatalogPageQuery} };
};

export async function ready(): Promise<boolean> {
  const shell = surface.napplet?.shell;
  if (!shell?.ready) return Boolean(surface.napplet?.relay);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([shell.ready(), new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error('Shell readiness timed out')), 5000);
    })]);
    return Boolean(surface.napplet?.relay);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export const query = relay.query.bind(relay);
export function catalogPaging(): CatalogPageQuery | undefined {
  const api = surface.hypergolic?.catalogPage;
  if (api?.version === 1 && typeof api.read === 'function') return api.read.bind(api);
}
export const canRead = () => Boolean(surface.napplet?.relay);
export const canReadResource = () => Boolean(surface.napplet?.resource);

function report(): SupportReport | undefined {
  const value = surface.hypergolicSupportReport;
  if (value?.schemaVersion === 2 && value.scope === 'published-napplets' && value.shell === 'Hypergolic' &&
    typeof value.profile === 'string' && value.profile.startsWith('hypergolic-native-') && Array.isArray(value.domains)) return value;
}

export function availability(name: string): Domain {
  const support = report();
  return support?.domains.find(domain => domain.domain === name) ??
    { domain: name, status: support ? 'unavailable' : 'unknown' };
}

export function compatibility(app: Publication): { label: string; tone: string; detail: string; requirementsAvailable: boolean } {
  const support = report();
  if (!support) return { label: 'Compatibility unknown', tone: 'neutral',
    detail: 'This shell has not provided an assessment for published Napplets.', requirementsAvailable: false };
  const formats = support.namedManifestFormats ?? ['legacy'];
  if (!formats.includes(app.format)) return { label: 'Manifest format unavailable on this shell', tone: 'warn',
    detail: 'This release uses a publication format this version of Hypergolic cannot open.', requirementsAvailable: false };
  if (app.required.some(name => availability(name).status === 'unavailable')) {
    return { label: 'Missing required capabilities', tone: 'warn',
      detail: 'The shell may open this Napplet after review. Some features may be missing.', requirementsAvailable: false };
  }
  if (app.required.some(name => availability(name).status === 'unknown')) {
    return { label: 'Compatibility unknown', tone: 'neutral',
      detail: 'The shell has not assessed every required capability.', requirementsAvailable: false };
  }
  if (app.optional.some(name => availability(name).status === 'unavailable')) {
    return { label: 'Optional features unavailable', tone: 'warn',
      detail: 'The shell reports support for the required capabilities. See Access for optional features.', requirementsAvailable: true };
  }
  return { label: 'Requirements available', tone: 'ready',
    detail: 'The shell reports support for the required capabilities. It verifies the download and reviews access when you open it.',
    requirementsAvailable: true };
}

function openingApi(): OpenApi | undefined {
  const api = surface.hypergolic?.publishedOpen;
  if (api?.version === 1 && typeof api.open === 'function') return api;
}

export function openMode(entry: CatalogEntry): 'direct' | 'settings' | 'blocked' | 'unknown' {
  if (entry.conflict || compatibility(entry.publication).label === 'Manifest format unavailable on this shell') return 'blocked';
  if (openingApi()) return 'direct';
  return report() ? 'settings' : 'unknown';
}

export function canPin(): boolean {
  const api = openingApi();
  return typeof api?.pin === 'function' && typeof api.unpin === 'function' && typeof api.pinState === 'function';
}

export async function readPinState(app: Publication): Promise<PinStatus> {
  try {
    const result = await openingApi()?.pinState?.(app.address, app.signed.event.id);
    return result?.status === 'pinned' || result?.status === 'unpinned' ? result.status : 'unavailable';
  } catch {return 'unavailable';}
}

export async function openPublication(app: Publication, operation: 'open' | 'pin' | 'unpin' = 'open'): Promise<OpenResult> {
  const api = openingApi();
  if (!api) return { status: 'unavailable' };
  try {
    const invoke = api[operation];
    if (typeof invoke !== 'function') return {status: 'unavailable'};
    const {status, reason} = await invoke.call(api, app.address, app.signed.event.id);
    if ((status === 'pinned' || status === 'unpinned') && status !== (operation === 'unpin' ? 'unpinned' : 'pinned')) return {status: 'unavailable'};
    if (!openStatuses.has(status)) return { status: 'unavailable' };
    if (reason && openFailureReasons.includes(reason) && status === (reason === 'workspace-full' ? 'unavailable' : 'failed')) {
      return { status, reason };
    }
    return { status };
  } catch {
    return { status: 'unavailable' };
  }
}

function setTheme(theme: Theme): boolean {
  const background = theme?.colors?.background;
  if (typeof background !== 'string' || !/^#(?:[a-f\d]{3}|[a-f\d]{6})$/i.test(background)) return false;
  const hex = background.length === 4 ? [...background.slice(1)].map(char => char + char).join('') : background.slice(1);
  const red = parseInt(hex.slice(0, 2), 16);
  const green = parseInt(hex.slice(2, 4), 16);
  const blue = parseInt(hex.slice(4, 6), 16);
  document.documentElement.dataset.theme = 0.2126 * red + 0.7152 * green + 0.0722 * blue >= 140 ? 'light' : 'dark';
  return true;
}

export async function connectTheme(): Promise<void> {
  let received = false;
  try {
    const subscription = themeOnChanged(theme => { received = setTheme(theme) || received; });
    window.addEventListener('pagehide', event => { if (!event.persisted) subscription.close(); });
  } catch {
    // A shell can offer theme.get without change notifications.
  }
  try {
    const theme = await themeGet();
    if (!received) setTheme(theme);
  } catch {
    // The CSS palette follows the system when the optional host theme is unavailable.
  }
}

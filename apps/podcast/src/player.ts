import {
  mediaCreateSession,
  mediaDestroySession,
  mediaSendCommand,
  mediaOnCapabilities,
  mediaOnState,
  mediaOnEnded,
  type MediaAction,
  type MediaState,
  type Subscription,
} from "@napplet/sdk";
import type { Episode } from "./catalog.ts";
import { LibraryStore, rememberCopy } from "./library.ts";

import { advancePlan, plan, preview, sequence, type Snapshot } from "./listening.ts";

type Mode = "discover" | "queue" | "next";
export class Player {
  status = "";
  readonly preview = preview();
  listening?: Snapshot;
  downloadStatus = "";
  private transfer = "";
  private activeDownloads: string[] = [];
  private wifiTransfer = false;
  private transferSubs: {close():void}[] = [];
  private retryPoint?: { id: string; time: number };
  position = 0;
  duration = 0;
  actions: MediaAction[] = [];
  private id = "";
  private episode = "";
  private subs: Subscription[] = [];
  private pendingSeek: number | undefined;
  private sentSeek = false;
  private lastQueued = 0;
  private lastTick = 0;
  private sequence = Promise.resolve();
  private alive = true;
  constructor(
    private lib: LibraryStore,
    private update: () => void,
    private notify: (text: string) => void,
  ) {}
  async recover() {
    const saved = this.lib.data.recovery;
    if (!saved || !this.preview?.recover) return;
    const point = await this.preview.recover(saved.revision);
    if (!this.alive || this.id || !point || point.revision !== saved.revision ||
        !Number.isInteger(point.index) || point.index < saved.index || point.index >= saved.ids.length ||
        !Number.isFinite(point.position) || point.position < 0 || point.position > 43200) return;
    await this.lib.change(l => {
      const plan = l.recovery;
      if (!plan || plan.revision !== saved.revision || plan.index !== saved.index ||
          l.current !== plan.ids[plan.index]) return false;
      if (point.index !== plan.index) {
        const entries = plan.ids.slice(plan.index).map(id => l.episodes[id]!);
        if (!advancePlan(l, entries, 0, point.index - plan.index)) return false;
      }
      l.positions[plan.ids[point.index]!] = point.position;
      delete l.recovery;
    });
  }
  get connected() {
    return !!this.id;
  }
  get restoringPosition() {
    return this.pendingSeek;
  }
  get pendingMoment() {
    // A non-seekable stream can advance while the saved point stays protected.
    if (this.position > 0 && !this.actions.includes("seek"))
      return undefined;
    return this.pendingSeek;
  }
  private enqueue(task: () => Promise<void>) {
    const op = this.sequence.then(task);
    this.sequence = op.catch(() => {});
    return op;
  }
  play(ep: Episode, mode: Mode = "discover", from?: number) {
    return this.enqueue(() => this.start(ep, mode, from));
  }
  private async start(ep: Episode, mode: Mode, from?: number) {
    if (!this.alive) return;
    if (this.transfer) throw Error("Finish or cancel the download before playing.");
    if (this.id && this.episode === ep.id && this.status !== "Ended") {
      if (from !== undefined) this.seek(from);
      if (this.status !== "Playing") this.resume();
      return;
    }
    const old = this.episode,
      oldTime = this.position;
    const saveOld = old && this.id && this.pendingSeek === undefined;
    let startAt = 0;
    let opened: string | undefined;
    let episodes: Episode[] = [];
    let request: ReturnType<typeof plan> | undefined;
    await this.lib.change(
      (l) => {
        if (saveOld) l.positions[old] = oldTime;
        // Resolve resume only once any outstanding checkpoint has finished.
        startAt = from ?? (this.retryPoint?.id === ep.id ? this.retryPoint.time : undefined)
          ?? l.positions[ep.id] ?? 0;
        const prev = l.current;
        if (prev && prev !== ep.id && !l.returning && mode === "discover")
          l.returning = prev;
        if (ep.id === l.returning || mode === "queue") l.returning = null;
        l.current = ep.id;
        l.episodes[ep.id] = ep;
        l.queue = l.queue.filter((id) => id !== ep.id);
        delete l.recovery;
        if (this.preview) {
          episodes = sequence(l, ep);
          request = plan(l, episodes, "play", startAt);
          if (this.preview.recover)
            l.recovery = {revision: request.revision, ids: episodes.map(item => item.id), index: 0};
        }
      },
      async () => {
        let failure = "This shell could not open the episode.";
        for (const source of [
          { url: ep.audio, mime: ep.mime },
          ...(ep.alternatives ?? []),
        ]) {
          const result = await mediaCreateSession({
            owner: "shell",
            ...(request && source.url === ep.audio ? {experimentalPlan: request} : {}),
            source: {
              url: source.url,
              ...(source.mime ? { mimeType: source.mime } : {}),
            },
            metadata: {
              title: ep.title,
              artist: ep.show,
              mediaType: "audio",
              ...(ep.duration ? { duration: ep.duration } : {}),
            },
          });
          if (result.sessionId && !result.error && result.owner === "shell") {
            if (source.url !== ep.audio) request = undefined;
            opened = result.sessionId;
            break;
          }
          if (result.error) failure = result.error;
          if (!/unsupported|format|codec/i.test(failure)) break;
        }
        if (!opened) throw Error(failure);
      },
    );
    const session = opened;
    if (!session) return;
    if (!this.alive) {
      mediaDestroySession(session);
      return;
    }
    this.detach(true);
    this.retryPoint = undefined;
    this.id = session;
    this.episode = ep.id;
    this.status = "Awaiting player";
    this.actions = [];
    this.position = 0;
    this.duration = ep.duration ?? 0;
    // A bookmark or cue is a requested seek, not a saved checkpoint.
    this.lastQueued = this.lib.data.positions[ep.id] ?? 0;
    this.lastTick = 0;
    this.pendingSeek = startAt > 0 ? startAt : undefined;
    this.sentSeek = false;
    let completed = false,
      requestedPlay = false,
      hadPlayback = false;
    let index = 0;
    const live = () => this.alive && this.id === session;
    const advance = () => {
      if (completed || !live()) return;
      completed = true;
      this.status = "Ended";
      void this.enqueue(async () => {
        await this.lib.settled();
        if (
          !this.alive ||
          this.episode !== ep.id ||
          this.lib.data.current !== ep.id
        )
          return;
        this.detach(true);
        await this.lib.change((l) => {
          delete l.positions[ep.id];
          l.current = null;
        });
        const l = this.lib.data;
        const next = l.returning || l.queue[0];
        if (next && l.episodes[next])
          await this.start(l.episodes[next], "next");
        this.update();
      }).catch((e) => {
        this.notify(String(e.message ?? e));
        this.update();
      });
    };
    const seekWhenReady = () => {
      if (
        live() &&
        this.pendingSeek !== undefined &&
        !this.sentSeek &&
        this.actions.includes("seek") &&
        hadPlayback
      ) {
        this.sentSeek = true;
        mediaSendCommand(session, "seek", this.pendingSeek);
      }
    };
    const handle = (s: MediaState) => {
      if (!live() || completed) return;
      if (s.status === "stopped" && s.reason === "ended") {
        advance();
        return;
      }
      if (s.status === "playing") hadPlayback = true;
      if (s.duration && Number.isFinite(s.duration)) this.duration = s.duration;
      if (
        s.position !== undefined &&
        Number.isFinite(s.position) &&
        s.position >= 0 &&
        // A failed decoder can report zero or the old start offset.
        // A user rewind is accepted on its normal seek confirmation.
        !(s.status === "stopped" && s.reason === "error" &&
          s.position < this.position)
      ) {
        if (this.pendingSeek !== undefined) {
          // A suspended guest can miss the initial seek and see only a later
          // pause. Accept progress from the matching native plan. A manual
          // seek still needs confirmation near the requested position.
          const resumed = request && !this.sentSeek && this.listening?.revision === request.revision &&
            (s.status === "playing" || (s.status === "paused" &&
              (s.reason === "user" || s.reason === "focus-lost" || this.listening.ready))) &&
            s.position > this.pendingSeek - 5;
          if (resumed || ((this.sentSeek || (request && s.status === "playing")) &&
              Math.abs(s.position - this.pendingSeek) < 5)) {
            this.pendingSeek = undefined;
            if (resumed) hadPlayback = true;
          }
        }
        this.position = s.position;
      }
      this.status = {
        playing: "Playing",
        paused: "Paused",
        stopped: "Stopped",
        buffering: "Buffering",
      }[s.status];
      if (
        !hadPlayback &&
        !this.actions.includes("play") &&
        (s.status === "stopped" || s.status === "paused")
      )
        this.status = "Awaiting player";
      seekWhenReady();
      if (
        this.pendingSeek === undefined &&
        (s.status !== "playing" || Date.now() - this.lastTick >= 5000)
      )
        this.checkpoint();
      this.update();
    };
    if (this.preview) {
      const subscription = this.preview.watch(session, (snapshot) => {
        if (!live() || completed || (request && request.revision !== snapshot.revision)) return;
        const next = snapshot.index ?? 0;
        if (next < index || next > 0 && !episodes[next]) return;
        if (next > index) {
          // Native sends the new index before its first buffering position.
          // Attribute even that first checkpoint to the new episode.
          const before = index;
          index = next;
          ep = episodes[next]!;
          this.episode = ep.id;
          this.position = this.lib.data.positions[ep.id] ?? 0;
          this.duration = ep.duration ?? 0;
          this.lastQueued = this.position;
          this.pendingSeek = this.position || undefined;
          startAt = this.position;
          this.sentSeek = false;
          hadPlayback = false;
          requestedPlay = true;
          void this.lib.change(l => {
            if (!advancePlan(l, episodes, before, next)) throw Error("Queue changed.");
            if (l.recovery && l.recovery.revision === request?.revision) l.recovery.index = next;
          }).then(() => this.update(), () => {
            if (live()) this.detach(true);
            this.notify("Queue changed. Start the next episode to continue.");
          });
        }
        this.listening = snapshot;
        const current = ep;
        if (snapshot.ready && snapshot.saved !== !!this.lib.data.offline?.includes(current.id)) {
          void this.markSaved(current, snapshot.saved);
        }
        this.update();
      });
      this.subs.push(subscription);
    }
    this.subs.push(
      mediaOnState(session, handle),
      mediaOnCapabilities(session, (actions) => {
        if (!live() || completed) return;
        this.actions = actions;
        seekWhenReady();
        if (!requestedPlay && !hadPlayback && actions.includes("play")) {
          requestedPlay = true;
          mediaSendCommand(session, "play");
        }
        this.update();
      }),
      mediaOnEnded(session, (record) => {
        if (!live()) return;
        if (record.reason === "ended") {
          advance();
          return;
        }
        this.checkpoint();
        // End reasons can include cancellation or a lost source. Only state
        // what the guest observed, without guessing about network errors.
        if (!hadPlayback) this.retryPoint = { id: ep.id, time: startAt };
        this.detach(false);
        this.status = hadPlayback ? "Stopped" : "Not started";
        this.update();
        if (!hadPlayback) this.notify("Playback didn’t start. Try again or choose another episode.");
      }),
    );
    this.update();
  }
  checkpoint() {
    const id = this.episode,
      pos = this.position;
    if (!id || this.lastQueued === pos || this.pendingSeek !== undefined) return;
    this.lastQueued = pos;
    this.lastTick = Date.now();
    const session = this.id;
    void this.lib.saveProgress(id, pos).then(() => {
      // The host can retire the session before the final save resolves.
      // Once detached, the player and Home both read the durable position.
      if (this.alive && !this.connected && this.lib.data.current === id) this.update();
    }, () => {
      if (session === this.id && this.lastQueued === pos) this.lastQueued = -1;
      if (this.alive && this.lib.data.current === id)
        this.notify("Could not save your listening position.");
    });
  }
  seek(seconds: number) {
    if (!this.id || !this.actions.includes("seek")) {
      this.notify("Seeking is unavailable for this source.");
      return;
    }
    const t = Math.max(0, Math.min(seconds, this.duration || Infinity));
    this.pendingSeek = t;
    this.sentSeek = true;
    mediaSendCommand(this.id, "seek", t);
    if (this.pendingSeek !== undefined) this.update();
  }
  resume() {
    if (this.id && this.actions.includes("play"))
      mediaSendCommand(this.id, "play");
    else this.notify("Use Play on the shell’s audio player.");
  }
  toggle() {
    if (this.status === "Playing" && this.actions.includes("pause"))
      mediaSendCommand(this.id, "pause");
    else if (this.id) this.resume();
    else {
      const id = this.lib.data.current;
      const ep = id && this.lib.data.episodes[id];
      if (ep) return this.play(ep);
    }
  }
  invalidateQueue() {
    if (this.id) this.preview?.cancelNext(this.id);
    if (this.transfer) this.cancelDownload();
  }
  async setSpeed(rate: number) {
    const ep = this.lib.data.episodes[this.episode];
    if (!ep || !this.preview || !this.listening?.ready || ![1, 1.25, 1.5, 2].includes(rate)) return;
    this.preview.setRate(this.id, rate);
    await this.lib.change(l => { l.rates = {...l.rates, [ep.showId]:rate}; });
  }
  timer(mode: string) {
    if (this.listening?.ready) this.preview?.setSleep(this.id, mode);
  }
  private markSaved(ep: Episode, saved: boolean) {
    return this.lib.change(l => {
      if (l.episodes[ep.id]?.audio !== ep.audio) {
        if (saved) rememberCopy(l, ep);
        else l.previousCopies = l.previousCopies?.filter(item => item.audio !== ep.audio);
        return;
      }
      l.previousCopies = l.previousCopies?.filter(item => item.audio !== ep.audio);
      const copies = new Set(l.offline);
      if (saved) { copies.add(ep.id); l.episodes[ep.id] = ep; }
      else copies.delete(ep.id);
      l.offline = [...copies];
      l.pendingDownloads = l.pendingDownloads?.filter(id => id !== ep.id);
    }).then(() => this.update(), () => this.notify("Could not save download status."));
  }
  get downloading() { return !!this.transfer; }
  async cancelPending() {
    const ids = this.activeDownloads;
    this.cancelDownload();
    await this.lib.change(l => {
      l.pendingDownloads = l.pendingDownloads?.filter(id => !ids.includes(id));
    });
  }
  cancelWifi() {
    if (this.wifiTransfer) this.cancelDownload();
  }
  cancelDownload() {
    this.activeDownloads = [];
    this.wifiTransfer = false;
    const id = this.transfer;
    this.transfer = "";
    for (const sub of this.transferSubs.splice(0)) sub.close();
    if (id) mediaDestroySession(id);
    this.downloadStatus = "";
  }
  download(entries: Episode[], mode: "save"|"wifi"|"remove") {
    return this.enqueue(async () => {
      const first = entries[0];
      const api = this.preview;
      if (!this.alive || !first || !api || this.transfer) return;
      if (this.id && this.status === "Playing") throw Error("Pause playback before downloading.");
      if (this.id) { this.checkpoint(); this.detach(true); }
      const list = entries.slice(0,4);
      if (mode === "save" && this.lib.data.pendingWifi?.includes(first.id)) mode = "wifi";
      if (mode === "wifi" && !this.lib.data.wifi) return;
      const request = plan(this.lib.data, list, mode);
      const options = {owner:"shell" as const, source:{url:first.audio}, experimentalPlan:request,
        metadata:{mediaType:"audio" as const, title:first.title, artist:first.show}};
      if (mode !== "remove") await this.lib.change(l => {
        for (const e of list) l.episodes[e.id] = e;
        if (mode === "wifi") l.pendingWifi = [...new Set([...(l.pendingWifi ?? []), ...list.map(e => e.id)])];
        l.pendingDownloads = Array.from(new Set([...(l.pendingDownloads ?? []), ...list.map(e => e.id)]));
      });
      const result = await mediaCreateSession(options);
      const id = result.sessionId;
      if (!id || result.error) throw Error(result.error || "Could not request download.");
      if (!this.alive || (mode === "wifi" && !this.lib.data.wifi)) { mediaDestroySession(id); return; }
      this.transfer = id;
      this.wifiTransfer = mode === "wifi";
      this.activeDownloads = mode === "remove" ? [] : list.map(e => e.id);
      this.downloadStatus = "Review in the shell";
      const done = new Set<number>();
      this.transferSubs.push(api.watch(id, snapshot => {
        if (this.transfer !== id || snapshot.revision !== request.revision) return;
        const index = snapshot.index ?? 0;
        const item = list[index];
        if (!item) return;
        this.downloadStatus = snapshot.waiting ? "Waiting for Wi-Fi" :
          item.title + (snapshot.download >= 0 ? " · " + snapshot.download + "%" : "");
        // While suspended we receive only the last snapshot. Native saves
        // run in order and advance only after installation succeeds.
        const complete = mode === "remove" ? !snapshot.saved : snapshot.saved;
        for (let i = 0; i < index + (complete ? 1 : 0); i++) {
          if (done.has(i)) continue;
          done.add(i);
          void this.markSaved(list[i]!, mode !== "remove");
        }
        this.update();
      }), mediaOnEnded(id, event => {
        if (this.transfer !== id) return;
        this.transfer = "";
        this.cancelDownload();
        this.downloadStatus = event.reason === "ended" && done.size === list.length
          ? mode === "remove" ? "Offline audio removed" : "Saved offline"
          : "Download interrupted. Retry when ready.";
        this.update();
      }));
      this.update();
    });
  }
  private detach(destroy: boolean) {
    this.listening = undefined;
    const id = this.id;
    this.id = "";
    this.episode = "";
    this.actions = [];
    this.pendingSeek = undefined;
    for (const s of this.subs.splice(0)) s.close();
    if (destroy && id) mediaDestroySession(id);
  }
  close() {
    this.alive = false;
    this.cancelDownload();
    this.checkpoint();
    this.detach(true);
  }
}

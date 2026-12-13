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
import { LibraryStore } from "./library.ts";

type Mode = "discover" | "queue" | "next";
export class Player {
  status = "";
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
      },
      async () => {
        let failure = "This shell could not open the episode.";
        for (const source of [
          { url: ep.audio, mime: ep.mime },
          ...(ep.alternatives ?? []),
        ]) {
          const result = await mediaCreateSession({
            owner: "shell",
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
    const live = () => this.alive && this.id === session;
    const advance = () => {
      if (completed || !live()) return;
      completed = true;
      this.status = "Ended";
      void this.enqueue(async () => {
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
        if (
          this.pendingSeek !== undefined &&
          this.sentSeek &&
          this.actions.includes("seek") &&
          Math.abs(s.position - this.pendingSeek) < 5
        )
          this.pendingSeek = undefined;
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
  private detach(destroy: boolean) {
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
    this.checkpoint();
    this.detach(true);
  }
}

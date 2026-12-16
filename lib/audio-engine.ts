import type { Song } from "./types";
import { songFileUrl } from "./utakit-client";

export interface AudioClockSnapshot {
  currentTime: number;
  duration: number;
}

type TimeListener = (snapshot: AudioClockSnapshot) => void;
type StateListener = (state: {
  isPlaying: boolean;
  isLoading: boolean;
  hasStems: boolean;
  error: string | null;
}) => void;
type EndedListener = () => void;

export class StemAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private instrumentalGain: GainNode | null = null;
  private vocalGain: GainNode | null = null;

  private primaryEl: HTMLAudioElement | null = null;
  private vocalEl: HTMLAudioElement | null = null;
  private primarySource: MediaElementAudioSourceNode | null = null;
  private vocalSource: MediaElementAudioSourceNode | null = null;

  private hasStems = false;
  private isPlaying = false;
  private isLoading = false;
  private error: string | null = null;

  private volume = 0.85;
  private muted = false;
  private vocalLevel = 1.0;

  private rafId: number | null = null;
  private loadSeq = 0;

  private timeListeners = new Set<TimeListener>();
  private stateListeners = new Set<StateListener>();
  private endedListeners = new Set<EndedListener>();

  private snapshot: AudioClockSnapshot = { currentTime: 0, duration: 0 };

  public subscribeTime(listener: TimeListener): () => void {
    this.timeListeners.add(listener);
    listener(this.snapshot);
    return () => {
      this.timeListeners.delete(listener);
    };
  }

  public subscribeState(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener({
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      hasStems: this.hasStems,
      error: this.error,
    });
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public onEnded(listener: EndedListener): () => void {
    this.endedListeners.add(listener);
    return () => {
      this.endedListeners.delete(listener);
    };
  }

  public getSnapshot(): AudioClockSnapshot {
    return this.snapshot;
  }

  private ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.instrumentalGain = this.ctx.createGain();
      this.vocalGain = this.ctx.createGain();

      this.instrumentalGain.connect(this.masterGain);
      this.vocalGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.applyGains(true);
    }

    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }

    return this.ctx;
  }

  private applyGains(immediate = false): void {
    if (!this.ctx || !this.masterGain || !this.instrumentalGain || !this.vocalGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const targetMaster = this.muted ? 0 : this.volume;
    const targetVocal = this.hasStems ? this.vocalLevel : 0;

    if (immediate) {
      this.masterGain.gain.setValueAtTime(targetMaster, now);
      this.instrumentalGain.gain.setValueAtTime(1, now);
      this.vocalGain.gain.setValueAtTime(targetVocal, now);
    } else {
      this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.015);
      this.instrumentalGain.gain.setTargetAtTime(1, now, 0.015);
      this.vocalGain.gain.setTargetAtTime(targetVocal, now, 0.02);
    }
  }

  private emitState(): void {
    const state = {
      isPlaying: this.isPlaying,
      isLoading: this.isLoading,
      hasStems: this.hasStems,
      error: this.error,
    };
    for (const listener of this.stateListeners) {
      listener(state);
    }
  }

  private emitTime(force = false): void {
    if (!this.primaryEl) return;
    const currentTime = this.primaryEl.currentTime || 0;
    const duration = Number.isFinite(this.primaryEl.duration)
      ? this.primaryEl.duration
      : this.snapshot.duration;

    if (
      force ||
      Math.abs(currentTime - this.snapshot.currentTime) > 0.008 ||
      Math.abs(duration - this.snapshot.duration) > 0.05
    ) {
      this.snapshot = { currentTime, duration };
      for (const listener of this.timeListeners) {
        listener(this.snapshot);
      }
    }
  }

  private teardownElements(): void {
    this.stopTicker();
    if (this.primaryEl) {
      this.primaryEl.pause();
      this.primaryEl.src = "";
      this.primaryEl.load();
    }
    if (this.vocalEl) {
      this.vocalEl.pause();
      this.vocalEl.src = "";
      this.vocalEl.load();
    }
    this.primarySource?.disconnect();
    this.vocalSource?.disconnect();
    this.primarySource = null;
    this.vocalSource = null;
    this.primaryEl = null;
    this.vocalEl = null;
    this.isPlaying = false;
  }

  public async load(song: Song, baseUrl: string, autoplay = true): Promise<void> {
    const seq = ++this.loadSeq;
    this.teardownElements();

    this.isLoading = true;
    this.error = null;
    this.hasStems = Boolean(song.files.instrumental && song.files.vocals);
    this.snapshot = { currentTime: 0, duration: song.duration ?? 0 };
    this.emitState();
    for (const listener of this.timeListeners) {
      listener(this.snapshot);
    }

    const ctx = this.ensureContext();

    const primaryFilename =
      this.hasStems && song.files.instrumental
        ? song.files.instrumental
        : song.files.playback;

    const primary = new Audio();
    primary.crossOrigin = "anonymous";
    primary.preload = "auto";
    primary.src = songFileUrl(baseUrl, song.id, primaryFilename);

    let vocal: HTMLAudioElement | null = null;
    if (this.hasStems && song.files.vocals) {
      vocal = new Audio();
      vocal.crossOrigin = "anonymous";
      vocal.preload = "auto";
      vocal.src = songFileUrl(baseUrl, song.id, song.files.vocals);
    }

    this.primaryEl = primary;
    this.vocalEl = vocal;

    this.primarySource = ctx.createMediaElementSource(primary);
    this.primarySource.connect(this.instrumentalGain!);

    if (vocal) {
      this.vocalSource = ctx.createMediaElementSource(vocal);
      this.vocalSource.connect(this.vocalGain!);
    }

    this.applyGains(true);

    primary.onloadedmetadata = () => {
      if (seq !== this.loadSeq) return;
      if (Number.isFinite(primary.duration) && primary.duration > 0) {
        this.snapshot = { currentTime: primary.currentTime, duration: primary.duration };
        this.emitTime(true);
      }
    };

    primary.onended = () => {
      if (seq !== this.loadSeq) return;
      this.isPlaying = false;
      this.stopTicker();
      this.vocalEl?.pause();
      this.emitState();
      for (const listener of this.endedListeners) {
        listener();
      }
    };

    primary.onerror = () => {
      if (seq !== this.loadSeq) return;
      this.isLoading = false;
      this.isPlaying = false;
      this.error = "Unable to load audio stream";
      this.emitState();
    };

    const waitReady = (el: HTMLAudioElement) =>
      new Promise<void>((resolve) => {
        if (el.readyState >= 3) {
          resolve();
          return;
        }
        const onReady = () => {
          cleanup();
          resolve();
        };
        const onErr = () => {
          cleanup();
          resolve();
        };
        const cleanup = () => {
          el.removeEventListener("canplay", onReady);
          el.removeEventListener("error", onErr);
        };
        el.addEventListener("canplay", onReady, { once: true });
        el.addEventListener("error", onErr, { once: true });
      });

    await Promise.all([waitReady(primary), vocal ? waitReady(vocal) : Promise.resolve()]);
    if (seq !== this.loadSeq) return;

    this.isLoading = false;
    this.emitTime(true);
    this.emitState();

    if (autoplay) {
      await this.play();
    }
  }

  public async play(): Promise<void> {
    if (!this.primaryEl) return;
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    if (this.vocalEl) {
      this.vocalEl.currentTime = this.primaryEl.currentTime;
    }

    try {
      await Promise.all([
        this.primaryEl.play(),
        this.vocalEl ? this.vocalEl.play() : Promise.resolve(),
      ]);
      this.isPlaying = true;
      this.error = null;
      this.startTicker();
      this.emitState();
    } catch (err) {
      this.isPlaying = false;
      this.error = err instanceof Error ? err.message : "Playback failed";
      this.emitState();
    }
  }

  public pause(): void {
    this.primaryEl?.pause();
    this.vocalEl?.pause();
    this.isPlaying = false;
    this.stopTicker();
    this.emitTime(true);
    this.emitState();
  }

  public async togglePlay(): Promise<void> {
    if (this.isPlaying) {
      this.pause();
    } else {
      await this.play();
    }
  }

  public seek(timeSeconds: number): void {
    if (!this.primaryEl) return;
    const maxDuration = Number.isFinite(this.primaryEl.duration)
      ? this.primaryEl.duration
      : this.snapshot.duration;
    const clamped = Math.max(0, Math.min(timeSeconds, maxDuration || timeSeconds));

    this.primaryEl.currentTime = clamped;
    if (this.vocalEl) {
      this.vocalEl.currentTime = clamped;
    }
    this.snapshot = { currentTime: clamped, duration: maxDuration || this.snapshot.duration };
    for (const listener of this.timeListeners) {
      listener(this.snapshot);
    }
  }

  public setVolume(value: number): void {
    this.volume = Math.max(0, Math.min(1, value));
    this.applyGains(false);
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyGains(false);
  }

  public setVocalLevel(level: number): void {
    this.vocalLevel = Math.max(0, Math.min(1, level));
    this.applyGains(false);
  }

  private startTicker(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      if (!this.isPlaying || !this.primaryEl) {
        this.rafId = null;
        return;
      }

      // Keep vocal stem tightly locked to instrumental stem
      if (this.vocalEl && !this.vocalEl.paused) {
        const drift = Math.abs(this.vocalEl.currentTime - this.primaryEl.currentTime);
        if (drift > 0.045) {
          this.vocalEl.currentTime = this.primaryEl.currentTime;
        }
      }

      this.emitTime(false);
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private stopTicker(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public destroy(): void {
    this.teardownElements();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

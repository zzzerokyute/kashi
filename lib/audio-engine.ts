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

  private instrumentalBuffer: AudioBuffer | null = null;
  private vocalBuffer: AudioBuffer | null = null;
  private instrumentalSource: AudioBufferSourceNode | null = null;
  private vocalSource: AudioBufferSourceNode | null = null;

  private hasStems = false;
  private isPlaying = false;
  private isLoading = false;
  private error: string | null = null;

  private volume = 0.85;
  private muted = false;
  private vocalLevel = 1.0;

  private duration = 0;
  private pausedOffset = 0;
  private startedAtCtxTime = 0;
  private offsetAtStart = 0;

  private rafId: number | null = null;
  private loadSeq = 0;
  private playbackGen = 0;
  private loadAbort: AbortController | null = null;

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

  private getCurrentTime(): number {
    if (!this.isPlaying || !this.ctx) {
      return this.pausedOffset;
    }
    const elapsed = Math.max(0, this.ctx.currentTime - this.startedAtCtxTime);
    return Math.max(0, Math.min(this.duration, this.offsetAtStart + elapsed));
  }

  private emitTime(force = false): void {
    const currentTime = this.getCurrentTime();
    if (
      force ||
      Math.abs(currentTime - this.snapshot.currentTime) > 0.008 ||
      Math.abs(this.duration - this.snapshot.duration) > 0.05
    ) {
      this.snapshot = { currentTime, duration: this.duration };
      for (const listener of this.timeListeners) {
        listener(this.snapshot);
      }
    }
  }

  private stopSources(): void {
    this.playbackGen += 1;
    this.stopTicker();

    if (this.instrumentalSource) {
      this.instrumentalSource.onended = null;
      try {
        this.instrumentalSource.stop();
      } catch {
        // already stopped
      }
      this.instrumentalSource.disconnect();
      this.instrumentalSource = null;
    }

    if (this.vocalSource) {
      this.vocalSource.onended = null;
      try {
        this.vocalSource.stop();
      } catch {
        // already stopped
      }
      this.vocalSource.disconnect();
      this.vocalSource = null;
    }
  }

  private async fetchAndDecode(
    url: string,
    ctx: AudioContext,
    signal: AbortSignal,
  ): Promise<AudioBuffer> {
    const res = await fetch(url, { signal });
    if (!res.ok) {
      throw new Error(`Failed to fetch audio (${res.status})`);
    }
    const arrayBuffer = await res.arrayBuffer();
    if (signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
    return ctx.decodeAudioData(arrayBuffer);
  }

  public async load(song: Song, baseUrl: string, autoplay = true): Promise<void> {
    const seq = ++this.loadSeq;
    this.loadAbort?.abort();
    const controller = new AbortController();
    this.loadAbort = controller;

    this.stopSources();
    this.instrumentalBuffer = null;
    this.vocalBuffer = null;
    this.isPlaying = false;
    this.isLoading = true;
    this.error = null;
    this.hasStems = Boolean(song.files.instrumental && song.files.vocals);
    this.duration = song.duration ?? 0;
    this.pausedOffset = 0;
    this.offsetAtStart = 0;
    this.snapshot = { currentTime: 0, duration: this.duration };
    this.emitState();
    this.emitTime(true);

    const ctx = this.ensureContext();
    const primaryFilename =
      this.hasStems && song.files.instrumental
        ? song.files.instrumental
        : song.files.playback;

    try {
      const [instBuf, voxBuf] = await Promise.all([
        this.fetchAndDecode(
          songFileUrl(baseUrl, song.id, primaryFilename),
          ctx,
          controller.signal,
        ),
        this.hasStems && song.files.vocals
          ? this.fetchAndDecode(
              songFileUrl(baseUrl, song.id, song.files.vocals),
              ctx,
              controller.signal,
            )
          : Promise.resolve(null),
      ]);

      if (seq !== this.loadSeq || controller.signal.aborted) return;

      this.instrumentalBuffer = instBuf;
      this.vocalBuffer = voxBuf;
      this.duration = voxBuf
        ? Math.max(instBuf.duration, voxBuf.duration)
        : instBuf.duration;
      this.pausedOffset = 0;
      this.isLoading = false;
      this.applyGains(true);
      this.emitTime(true);
      this.emitState();

      if (autoplay) {
        await this.play();
      }
    } catch (err) {
      if (seq !== this.loadSeq || controller.signal.aborted) return;
      this.isLoading = false;
      this.isPlaying = false;
      this.error = err instanceof Error ? err.message : "Unable to load audio stream";
      this.emitState();
    }
  }

  private startSources(offset: number): void {
    if (!this.ctx || !this.instrumentalBuffer || !this.instrumentalGain || !this.vocalGain) {
      return;
    }

    this.stopSources();
    const gen = this.playbackGen;

    const clampedOffset = Math.max(0, Math.min(offset, Math.max(0, this.duration - 0.01)));
    const instSrc = this.ctx.createBufferSource();
    instSrc.buffer = this.instrumentalBuffer;
    instSrc.connect(this.instrumentalGain);

    let voxSrc: AudioBufferSourceNode | null = null;
    if (this.vocalBuffer) {
      voxSrc = this.ctx.createBufferSource();
      voxSrc.buffer = this.vocalBuffer;
      voxSrc.connect(this.vocalGain);
    }

    // Schedule both stems at the exact same AudioContext hardware frame
    const when = this.ctx.currentTime + 0.015;
    this.startedAtCtxTime = when;
    this.offsetAtStart = clampedOffset;
    this.pausedOffset = clampedOffset;

    instSrc.onended = () => {
      if (gen !== this.playbackGen || !this.isPlaying) return;
      this.isPlaying = false;
      this.pausedOffset = 0;
      this.stopSources();
      this.emitTime(true);
      this.emitState();
      for (const listener of this.endedListeners) {
        listener();
      }
    };

    this.instrumentalSource = instSrc;
    this.vocalSource = voxSrc;

    instSrc.start(when, clampedOffset);
    voxSrc?.start(when, clampedOffset);

    this.isPlaying = true;
    this.error = null;
    this.emitTime(true);
    this.startTicker();
    this.emitState();
  }

  public async play(): Promise<void> {
    if (!this.instrumentalBuffer) return;
    const ctx = this.ensureContext();
    if (ctx.state === "suspended") {
      await ctx.resume();
    }

    const startOffset =
      this.pausedOffset >= this.duration - 0.05 ? 0 : this.pausedOffset;
    this.startSources(startOffset);
  }

  public pause(): void {
    if (!this.isPlaying) return;
    this.pausedOffset = this.getCurrentTime();
    this.isPlaying = false;
    this.stopSources();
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
    if (!this.instrumentalBuffer) return;
    const clamped = Math.max(0, Math.min(timeSeconds, this.duration));
    this.pausedOffset = clamped;
    this.offsetAtStart = clamped;

    if (this.isPlaying) {
      this.startSources(clamped);
    } else {
      this.emitTime(true);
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
      if (!this.isPlaying) {
        this.rafId = null;
        return;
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
    this.loadAbort?.abort();
    this.stopSources();
    this.instrumentalBuffer = null;
    this.vocalBuffer = null;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}

import type { ShotPatternId } from '../config/constants';
import type { FxEvent } from '../core/world';

interface WebkitAudioWindow extends Window {
  webkitAudioContext?: typeof AudioContext;
}

interface AudioSessionNavigator extends Navigator {
  audioSession?: { type?: string };
}

const MASTER_GAIN_LEVEL = 0.58;
const MAX_ACTIVE_VOICES = 14;

const COOLDOWN_MS: Record<FxEvent['kind'], number> = {
  shot: 45,
  empty_shot: 220,
  splash: 90,
  swim_ripple: 260,
  ko: 110,
  countdown: 350,
  goal: 400,
  finish: 400,
  promote: 400,
};

/**
 * Web Audio API のみで効果音を完全プロシージャル合成する軽量サウンドエンジン。
 * 外部音声ファイルゼロ・ヘッドレスや非対応環境でも例外を投げず安全に無音フォールバックする。
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private suspendedByPlatform = false;
  private unlockedOnce = false;
  private activeVoices = 0;
  private readonly lastPlayedAt = new Map<string, number>();

  private isEffectivelyEnabled(): boolean {
    return this.enabled && !this.suspendedByPlatform;
  }

  private setPlaybackAudioSession(): void {
    if (typeof navigator === 'undefined') {
      return;
    }
    try {
      const nav = navigator as AudioSessionNavigator;
      if (nav.audioSession && nav.audioSession.type !== 'playback') {
        nav.audioSession.type = 'playback';
      }
    } catch {
      // Safari 17 未満・非対応環境では無視
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  isSuspendedByPlatform(): boolean {
    return this.suspendedByPlatform;
  }

  setSuspendedByPlatform(suspended: boolean): void {
    this.suspendedByPlatform = suspended;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setTargetAtTime(
          this.isEffectivelyEnabled() ? MASTER_GAIN_LEVEL : 0,
          this.ctx.currentTime,
          0.01,
        );
      } catch {
        // AudioContext 操作失敗時は無音フォールバック
      }
    }
    if (this.ctx) {
      try {
        if (suspended && this.ctx.state === 'running') {
          void this.ctx.suspend().catch(() => {});
        } else if (
          !suspended &&
          this.enabled &&
          this.ctx.state === 'suspended'
        ) {
          void this.ctx.resume().catch(() => {});
        }
      } catch {
        // 状態切替非対応環境は無視
      }
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (this.masterGain && this.ctx) {
      try {
        this.masterGain.gain.setTargetAtTime(
          this.isEffectivelyEnabled() ? MASTER_GAIN_LEVEL : 0,
          this.ctx.currentTime,
          0.015,
        );
      } catch {
        // AudioContext 操作失敗時は無音フォールバック
      }
    }
  }

  unlock(): void {
    if (!this.isEffectivelyEnabled()) {
      return;
    }
    this.setPlaybackAudioSession();
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    if (ctx.state !== 'running') {
      try {
        const res = ctx.resume();
        if (res && typeof res.catch === 'function') {
          res.catch(() => {
            // 自動再生制限下の拒否は無視
          });
        }
      } catch {
        // 無視
      }
    }
    if (!this.unlockedOnce || ctx.state !== 'running') {
      try {
        const buf = ctx.createBuffer(1, 1, 22050);
        const src = ctx.createBufferSource();
        src.buffer = buf;
        src.connect(ctx.destination);
        src.start(0);
        this.unlockedOnce = true;
      } catch {
        // 無音バッファ再生不可環境は無視
      }
    }
  }

  playUiConfirm(): void {
    if (!this.isEffectivelyEnabled()) {
      return;
    }
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) {
      return;
    }
    try {
      this.playTone(ctx, this.masterGain, {
        type: 'triangle',
        startFreq: 660,
        endFreq: 880,
        duration: 0.055,
        gain: 0.36,
      });
      this.playTone(ctx, this.masterGain, {
        type: 'triangle',
        startFreq: 880,
        endFreq: 1046,
        duration: 0.07,
        gain: 0.32,
        delay: 0.045,
      });
    } catch {
      // 再生例外は無視
    }
  }

  playStepTick(up: boolean): void {
    if (!this.isEffectivelyEnabled()) {
      return;
    }
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running') {
      return;
    }
    try {
      this.playTone(ctx, this.masterGain, {
        type: 'triangle',
        startFreq: up ? 560 : 440,
        endFreq: up ? 680 : 360,
        duration: 0.028,
        gain: 0.22,
      });
    } catch {
      // 再生例外は無視
    }
  }

  playUpgradeChime(): void {
    if (!this.isEffectivelyEnabled()) {
      return;
    }
    this.unlock();
    const ctx = this.ctx;
    if (!ctx || !this.masterGain) {
      return;
    }
    try {
      this.playArpeggio(ctx, this.masterGain, [523.25, 659.25, 783.99], 0.055);
    } catch {
      // 再生例外は無視
    }
  }

  playEvents(events: readonly FxEvent[]): void {
    if (!this.isEffectivelyEnabled() || events.length === 0) {
      return;
    }
    const ctx = this.ctx;
    if (!ctx || !this.masterGain || ctx.state !== 'running') {
      return;
    }

    const nowMs = performance.now();
    // 1 フレーム内で大量イベントが来た場合は直近のみ再生して負荷を抑える
    const slice = events.length > 12 ? events.slice(-12) : events;
    for (const ev of slice) {
      if (this.activeVoices >= MAX_ACTIVE_VOICES) {
        break;
      }
      const key =
        ev.kind === 'shot' ? `shot:${ev.pattern ?? 'standard'}` : ev.kind;
      const cooldown = COOLDOWN_MS[ev.kind];
      const prev = this.lastPlayedAt.get(key) ?? -Infinity;
      if (nowMs - prev < cooldown) {
        continue;
      }
      this.lastPlayedAt.set(key, nowMs);
      this.triggerEvent(ctx, this.masterGain, ev);
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    if (typeof window === 'undefined') {
      return null;
    }
    try {
      const Ctor =
        window.AudioContext ?? (window as WebkitAudioWindow).webkitAudioContext;
      if (!Ctor) {
        return null;
      }
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.isEffectivelyEnabled() ? MASTER_GAIN_LEVEL : 0;
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -12;
        comp.knee.value = 18;
        comp.ratio.value = 6;
        comp.attack.value = 0.004;
        comp.release.value = 0.12;
        master.connect(comp);
        comp.connect(ctx.destination);
      } else {
        master.connect(ctx.destination);
      }
      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer | null {
    try {
      const length = Math.max(1, Math.floor(ctx.sampleRate * 0.12));
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
      const data = buffer.getChannelData(0);
      // 決定論的な簡易擬似ノイズ波形
      let state = 0x12345678;
      for (let i = 0; i < length; i++) {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        data[i] = (state / 0xffffffff) * 2 - 1;
      }
      return buffer;
    } catch {
      return null;
    }
  }

  private triggerEvent(ctx: AudioContext, dest: GainNode, ev: FxEvent): void {
    try {
      switch (ev.kind) {
        case 'shot':
          this.playShot(ctx, dest, ev.pattern ?? 'standard');
          break;
        case 'empty_shot':
          this.playEmptyShot(ctx, dest);
          break;
        case 'splash':
          this.playSplash(ctx, dest);
          break;
        case 'swim_ripple':
          this.playSwimRipple(ctx, dest);
          break;
        case 'ko':
          this.playKo(ctx, dest);
          break;
        case 'countdown':
          this.playCountdown(ctx, dest);
          break;
        case 'goal':
          this.playArpeggio(ctx, dest, [523.25, 659.25, 783.99, 1046.5], 0.065);
          break;
        case 'finish':
          this.playArpeggio(ctx, dest, [392.0, 523.25, 659.25], 0.08);
          break;
        case 'promote':
          this.playArpeggio(ctx, dest, [587.33, 739.99, 880.0, 1174.66], 0.075);
          break;
      }
    } catch {
      // 再生例外は無視して安全継続
    }
  }

  private playTone(
    ctx: AudioContext,
    dest: GainNode,
    opts: {
      type: OscillatorType;
      startFreq: number;
      endFreq: number;
      duration: number;
      gain: number;
      delay?: number;
    },
  ): void {
    const t0 = ctx.currentTime + (opts.delay ?? 0);
    const t1 = t0 + opts.duration;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = opts.type;
    osc.frequency.setValueAtTime(Math.max(30, opts.startFreq), t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, opts.endFreq), t1);

    g.gain.setValueAtTime(0.0001, t0);
    g.gain.linearRampToValueAtTime(
      opts.gain,
      t0 + Math.min(0.012, opts.duration * 0.25),
    );
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    osc.connect(g);
    g.connect(dest);
    this.activeVoices += 1;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      osc.disconnect();
      g.disconnect();
    };
    osc.start(t0);
    osc.stop(t1 + 0.01);
  }

  private playNoise(
    ctx: AudioContext,
    dest: GainNode,
    duration: number,
    gain: number,
    filterFreq: number,
  ): void {
    if (!this.noiseBuffer) {
      return;
    }
    const t0 = ctx.currentTime;
    const t1 = t0 + duration;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(filterFreq, t0);
    filter.Q.value = 1.4;

    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t1);

    src.connect(filter);
    filter.connect(g);
    g.connect(dest);
    this.activeVoices += 1;
    src.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      src.disconnect();
      filter.disconnect();
      g.disconnect();
    };
    src.start(t0);
    src.stop(t1 + 0.01);
  }

  private playShot(
    ctx: AudioContext,
    dest: GainNode,
    pattern: ShotPatternId,
  ): void {
    switch (pattern) {
      case 'standard':
        this.playTone(ctx, dest, {
          type: 'triangle',
          startFreq: 520,
          endFreq: 240,
          duration: 0.06,
          gain: 0.42,
        });
        break;
      case 'spread':
        this.playTone(ctx, dest, {
          type: 'triangle',
          startFreq: 350,
          endFreq: 160,
          duration: 0.08,
          gain: 0.4,
        });
        this.playNoise(ctx, dest, 0.065, 0.32, 1200);
        break;
      case 'burst':
        this.playTone(ctx, dest, {
          type: 'square',
          startFreq: 740,
          endFreq: 420,
          duration: 0.045,
          gain: 0.28,
        });
        break;
      case 'sniper':
        this.playTone(ctx, dest, {
          type: 'sawtooth',
          startFreq: 1180,
          endFreq: 300,
          duration: 0.14,
          gain: 0.34,
        });
        break;
      case 'lob':
        this.playTone(ctx, dest, {
          type: 'sine',
          startFreq: 220,
          endFreq: 88,
          duration: 0.13,
          gain: 0.5,
        });
        break;
    }
  }

  private playEmptyShot(ctx: AudioContext, dest: GainNode): void {
    this.playNoise(ctx, dest, 0.04, 0.28, 2400);
    this.playTone(ctx, dest, {
      type: 'square',
      startFreq: 180,
      endFreq: 125,
      duration: 0.032,
      gain: 0.24,
    });
    this.playTone(ctx, dest, {
      type: 'square',
      startFreq: 150,
      endFreq: 110,
      duration: 0.03,
      gain: 0.16,
      delay: 0.045,
    });
  }

  private playSplash(ctx: AudioContext, dest: GainNode): void {
    this.playTone(ctx, dest, {
      type: 'sine',
      startFreq: 420,
      endFreq: 690,
      duration: 0.048,
      gain: 0.26,
    });
  }

  private playSwimRipple(ctx: AudioContext, dest: GainNode): void {
    this.playTone(ctx, dest, {
      type: 'sine',
      startFreq: 170,
      endFreq: 265,
      duration: 0.095,
      gain: 0.28,
    });
  }

  private playKo(ctx: AudioContext, dest: GainNode): void {
    this.playTone(ctx, dest, {
      type: 'sawtooth',
      startFreq: 300,
      endFreq: 72,
      duration: 0.18,
      gain: 0.44,
    });
    this.playNoise(ctx, dest, 0.09, 0.34, 900);
  }

  private playCountdown(ctx: AudioContext, dest: GainNode): void {
    this.playTone(ctx, dest, {
      type: 'sine',
      startFreq: 880,
      endFreq: 840,
      duration: 0.055,
      gain: 0.36,
    });
  }

  private playArpeggio(
    ctx: AudioContext,
    dest: GainNode,
    notes: readonly number[],
    stepSec: number,
  ): void {
    for (let i = 0; i < notes.length; i++) {
      const freq = notes[i];
      if (!freq) continue;
      this.playTone(ctx, dest, {
        type: 'triangle',
        startFreq: freq,
        endFreq: freq * 1.01,
        duration: 0.16,
        gain: 0.4,
        delay: i * stepSec,
      });
    }
  }
}

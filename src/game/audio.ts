// Hybrid Audio Engine for XO SLUG (XO_Slug_Audio_Lite):
// - Streams all 8 music tracks via HTML5 <audio> elements (preload="none"/"metadata", loop=true)
//   so music starts almost instantly without downloading or decoding full tracks upfront.
// - Uses Web Audio API AudioBuffers ONLY for the 34 short SFX samples (cached via Cache Storage API).
// - Smooth 1-second music crossfades at ~45% volume so SFX & voices stay crisp.
// - Per-sound SFX voice pool capped at max 4 simultaneous copies + pitch randomization (0.92 - 1.08).
// - Dedicated looping vehicle engine sound + preserved announcer voices & mute control.

import { fetchCachedArrayBuffer, warmCacheUrl } from './assetCache';

export type BgmTrack = 'NONE' | 'TITLE' | 'STAGE' | 'BOSS' | 'FINAL_BOSS' | 'VICTORY';
export type AmbienceKind = 'NONE' | 'RAIN' | 'WIND' | 'ENGINE' | 'ALARM';

export const MUSIC_URLS = {
  title_theme: '/assets/aistudio/title_theme_1e2fe5d7.mp3',
  level1_market_street: '/assets/aistudio/level1_market_street_699e58a3.mp3',
  level2_liquidation_docks: '/assets/aistudio/level2_liquidation_docks_45e6ac85.mp3',
  level3_gas_fee_canyon: '/assets/aistudio/level3_gas_fee_canyon_cfb963db.mp3',
  level4_cold_wallet_tundra: '/assets/aistudio/level4_cold_wallet_tundra_9645cc02.mp3',
  level5_leverage_skies: '/assets/aistudio/level5_leverage_skies_ad05fdf5.mp3',
  level6_bear_fortress: '/assets/aistudio/level6_bear_fortress_9ae31a2d.mp3',
  boss_battle: '/assets/aistudio/boss_battle_f2e01304.mp3',
} as const;

export const SFX_URLS = {
  bear_scream_fall: '/assets/aistudio/bear_scream_fall_4f0bc75c.mp3',
  bomb_blast_big: '/assets/aistudio/bomb_blast_big_3a03bd0f.mp3',
  bomb_throw: '/assets/aistudio/bomb_throw_e7b7f1c4.mp3',
  boss_death_explosion: '/assets/aistudio/boss_death_explosion_a8ba0603.mp3',
  boss_part_destroyed: '/assets/aistudio/boss_part_destroyed_2d1a40f9.mp3',
  boss_roar: '/assets/aistudio/boss_roar_d99b1d93.mp3',
  boss_warning_alarm: '/assets/aistudio/boss_warning_alarm_76594a80.mp3',
  bullet_hit_flesh: '/assets/aistudio/bullet_hit_flesh_5d4c011a.mp3',
  bullet_hit_metal: '/assets/aistudio/bullet_hit_metal_7a242cd2.mp3',
  chick_rescue: '/assets/aistudio/chick_rescue_97e7a63e.mp3',
  coin_pickup: '/assets/aistudio/coin_pickup_c60e55b4.mp3',
  cp_point_pickup: '/assets/aistudio/cp_point_pickup_4a39459f.mp3',
  drone_crash: '/assets/aistudio/drone_crash_981ac55c.mp3',
  enemy_death_grunt: '/assets/aistudio/enemy_death_grunt_d324cb6f.mp3',
  explosion_small: '/assets/aistudio/explosion_small_eaef5093.mp3',
  flamethrower: '/assets/aistudio/flamethrower_20b48262.mp3',
  footstep_snow: '/assets/aistudio/footstep_snow_e1d43754.mp3',
  game_over: '/assets/aistudio/game_over_31fecb84.mp3',
  health_pickup: '/assets/aistudio/health_pickup_867944a8.mp3',
  heavy_mg_burst: '/assets/aistudio/heavy_mg_burst_7500ad0c.mp3',
  jump: '/assets/aistudio/jump_c3df6802.mp3',
  land_thud: '/assets/aistudio/land_thud_adede57f.mp3',
  laser_freeze_ray: '/assets/aistudio/laser_freeze_ray_07cc8b70.mp3',
  level_complete: '/assets/aistudio/level_complete_a954bdba.mp3',
  menu_move: '/assets/aistudio/menu_move_4f564339.mp3',
  menu_select: '/assets/aistudio/menu_select_66ddb442.mp3',
  pistol_shot: '/assets/aistudio/pistol_shot_dbb315eb.mp3',
  player_hurt: '/assets/aistudio/player_hurt_326bfddc.mp3',
  rocket_explosion: '/assets/aistudio/rocket_explosion_462e1526.mp3',
  rocket_launch: '/assets/aistudio/rocket_launch_ea0504a1.mp3',
  shell_casing: '/assets/aistudio/shell_casing_f403b078.mp3',
  shotgun_blast: '/assets/aistudio/shotgun_blast_c6a3dc2e.mp3',
  vehicle_engine: '/assets/aistudio/vehicle_engine_dac70f1d.mp3',
  weapon_pickup: '/assets/aistudio/weapon_pickup_320f243e.mp3',
} as const;

export type MusicSampleKey = keyof typeof MUSIC_URLS;
export type SfxSampleKey = keyof typeof SFX_URLS;

export type SfxKind =
  | 'PISTOL'
  | 'HMG'
  | 'HMG_BURST'
  | 'FLAME'
  | 'SHOTGUN'
  | 'ROCKET'
  | 'ROCKET_EXPLOSION'
  | 'TANK_CANNON'
  | 'MELEE'
  | 'JUMP'
  | 'LAND'
  | 'SLIDE'
  | 'FOOTSTEP_SNOW'
  | 'SHELL_CASING'
  | 'GRENADE_THROW'
  | 'GRENADE_BOUNCE'
  | 'BOMB_BLAST_BIG'
  | 'EXPLOSION'
  | 'EXPLOSION_SMALL'
  | 'BIG_EXPLOSION'
  | 'BOSS_DEATH_EXPLOSION'
  | 'DRONE_CRASH'
  | 'BEAR_SCREAM_FALL'
  | 'HIT_FLESH'
  | 'HIT_METAL'
  | 'PART_BREAK'
  | 'BOSS_ROAR'
  | 'TELEGRAPH_BEEP'
  | 'ENEMY_SCREAM'
  | 'ENEMY_DEATH'
  | 'PLAYER_HURT'
  | 'PLAYER_DEATH'
  | 'PICKUP'
  | 'COIN'
  | 'WEAPON_PICKUP'
  | 'HEALTH_PICKUP'
  | 'ONE_UP'
  | 'XO_COIN'
  | 'CP_PICKUP'
  | 'HOSTAGE'
  | 'WARNING'
  | 'BOSS_WARNING'
  | 'LASER'
  | 'FREEZE'
  | 'TRAIN_HORN'
  | 'SPLASH'
  | 'DIALOGUE_BLIP'
  | 'LEVEL_CLEAR'
  | 'GAME_OVER'
  | 'TALLY_TICK'
  | 'PAUSE'
  | 'MENU_MOVE'
  | 'MENU_CLICK'
  | 'MENU_SELECT';

interface SfxDispatchSpec {
  sample: SfxSampleKey;
  volume?: number;
  pitchRandom?: boolean;
  minIntervalMs?: number;
}

const SFX_MAP: Record<SfxKind, SfxDispatchSpec> = {
  PISTOL: { sample: 'pistol_shot', volume: 0.78, pitchRandom: true, minIntervalMs: 45 },
  HMG: { sample: 'heavy_mg_burst', volume: 0.72, pitchRandom: true, minIntervalMs: 250 },
  HMG_BURST: { sample: 'heavy_mg_burst', volume: 0.78, pitchRandom: true, minIntervalMs: 250 },
  SHOTGUN: { sample: 'shotgun_blast', volume: 0.88, pitchRandom: true, minIntervalMs: 80 },
  FLAME: { sample: 'flamethrower', volume: 0.74, pitchRandom: true, minIntervalMs: 220 },
  ROCKET: { sample: 'rocket_launch', volume: 0.84, pitchRandom: true, minIntervalMs: 90 },
  ROCKET_EXPLOSION: { sample: 'rocket_explosion', volume: 0.92, pitchRandom: true, minIntervalMs: 60 },
  TANK_CANNON: { sample: 'shotgun_blast', volume: 0.92, pitchRandom: true, minIntervalMs: 100 },
  MELEE: { sample: 'bullet_hit_flesh', volume: 0.78, pitchRandom: true, minIntervalMs: 60 },
  JUMP: { sample: 'jump', volume: 0.72, minIntervalMs: 60 },
  LAND: { sample: 'land_thud', volume: 0.65, pitchRandom: true, minIntervalMs: 70 },
  SLIDE: { sample: 'land_thud', volume: 0.55, pitchRandom: true, minIntervalMs: 90 },
  FOOTSTEP_SNOW: { sample: 'footstep_snow', volume: 0.45, pitchRandom: true, minIntervalMs: 170 },
  SHELL_CASING: { sample: 'shell_casing', volume: 0.24, pitchRandom: true, minIntervalMs: 140 },
  GRENADE_THROW: { sample: 'bomb_throw', volume: 0.75, minIntervalMs: 70 },
  GRENADE_BOUNCE: { sample: 'bullet_hit_metal', volume: 0.35, pitchRandom: true, minIntervalMs: 50 },
  BOMB_BLAST_BIG: { sample: 'bomb_blast_big', volume: 0.95, pitchRandom: true, minIntervalMs: 60 },
  EXPLOSION: { sample: 'explosion_small', volume: 0.85, pitchRandom: true, minIntervalMs: 55 },
  EXPLOSION_SMALL: { sample: 'explosion_small', volume: 0.85, pitchRandom: true, minIntervalMs: 55 },
  BIG_EXPLOSION: { sample: 'bomb_blast_big', volume: 0.92, pitchRandom: true, minIntervalMs: 65 },
  BOSS_DEATH_EXPLOSION: { sample: 'boss_death_explosion', volume: 1.0, pitchRandom: false, minIntervalMs: 200 },
  DRONE_CRASH: { sample: 'drone_crash', volume: 0.88, pitchRandom: true, minIntervalMs: 70 },
  BEAR_SCREAM_FALL: { sample: 'bear_scream_fall', volume: 0.86, pitchRandom: true, minIntervalMs: 80 },
  HIT_FLESH: { sample: 'bullet_hit_flesh', volume: 0.68, pitchRandom: true, minIntervalMs: 42 },
  HIT_METAL: { sample: 'bullet_hit_metal', volume: 0.66, pitchRandom: true, minIntervalMs: 42 },
  PART_BREAK: { sample: 'boss_part_destroyed', volume: 0.95, pitchRandom: true, minIntervalMs: 90 },
  BOSS_ROAR: { sample: 'boss_roar', volume: 0.95, pitchRandom: false, minIntervalMs: 250 },
  TELEGRAPH_BEEP: { sample: 'boss_warning_alarm', volume: 0.32, pitchRandom: false, minIntervalMs: 280 },
  ENEMY_SCREAM: { sample: 'enemy_death_grunt', volume: 0.78, pitchRandom: true, minIntervalMs: 70 },
  ENEMY_DEATH: { sample: 'enemy_death_grunt', volume: 0.82, pitchRandom: true, minIntervalMs: 65 },
  PLAYER_HURT: { sample: 'player_hurt', volume: 0.92, pitchRandom: false, minIntervalMs: 120 },
  PLAYER_DEATH: { sample: 'player_hurt', volume: 1.0, pitchRandom: false, minIntervalMs: 150 },
  PICKUP: { sample: 'coin_pickup', volume: 0.78, minIntervalMs: 45 },
  COIN: { sample: 'coin_pickup', volume: 0.78, minIntervalMs: 45 },
  WEAPON_PICKUP: { sample: 'weapon_pickup', volume: 0.88, minIntervalMs: 80 },
  HEALTH_PICKUP: { sample: 'health_pickup', volume: 0.88, minIntervalMs: 80 },
  ONE_UP: { sample: 'health_pickup', volume: 0.95, minIntervalMs: 100 },
  XO_COIN: { sample: 'cp_point_pickup', volume: 0.9, minIntervalMs: 60 },
  CP_PICKUP: { sample: 'cp_point_pickup', volume: 0.92, minIntervalMs: 60 },
  HOSTAGE: { sample: 'chick_rescue', volume: 0.9, minIntervalMs: 80 },
  WARNING: { sample: 'boss_warning_alarm', volume: 0.88, minIntervalMs: 250 },
  BOSS_WARNING: { sample: 'boss_warning_alarm', volume: 0.9, minIntervalMs: 250 },
  LASER: { sample: 'laser_freeze_ray', volume: 0.84, pitchRandom: true, minIntervalMs: 160 },
  FREEZE: { sample: 'laser_freeze_ray', volume: 0.86, pitchRandom: true, minIntervalMs: 160 },
  TRAIN_HORN: { sample: 'boss_roar', volume: 0.8, pitchRandom: false, minIntervalMs: 250 },
  SPLASH: { sample: 'land_thud', volume: 0.75, pitchRandom: true, minIntervalMs: 80 },
  DIALOGUE_BLIP: { sample: 'menu_move', volume: 0.14, pitchRandom: false, minIntervalMs: 95 },
  LEVEL_CLEAR: { sample: 'level_complete', volume: 0.92, minIntervalMs: 400 },
  GAME_OVER: { sample: 'game_over', volume: 0.92, minIntervalMs: 400 },
  TALLY_TICK: { sample: 'coin_pickup', volume: 0.38, minIntervalMs: 55 },
  PAUSE: { sample: 'menu_select', volume: 0.72, minIntervalMs: 80 },
  MENU_MOVE: { sample: 'menu_move', volume: 0.65, minIntervalMs: 45 },
  MENU_CLICK: { sample: 'menu_select', volume: 0.76, minIntervalMs: 45 },
  MENU_SELECT: { sample: 'menu_select', volume: 0.76, minIntervalMs: 45 },
};

export const LEVEL_MUSIC_MAP: Record<number, MusicSampleKey> = {
  1: 'level1_market_street',
  2: 'level2_liquidation_docks',
  3: 'level3_gas_fee_canyon',
  4: 'level4_cold_wallet_tundra',
  5: 'level5_leverage_skies',
  6: 'level6_bear_fortress',
};

const MAX_VOICES_PER_SFX = 4;
const CROSSFADE_SEC = 1.0;
// Scale default saved musicVolume (0.7) to ~45% so SFX and announcer voices always stay clear
const MUSIC_MIX_SCALE = 0.643;

interface StreamingMusicChannel {
  key: MusicSampleKey;
  audio: HTMLAudioElement;
  // Normalized fade level [0..1] multiplied by target music volume
  fade: number;
  targetFade: number;
  fadeRate: number; // change per second
  stopOnZero: boolean;
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private sfxBus: GainNode | null = null;

  // Web Audio buffers ONLY for short SFX
  private sfxBuffers = new Map<SfxSampleKey, AudioBuffer>();
  private pendingSfxRaw = new Map<SfxSampleKey, ArrayBuffer>();
  private corePreloadPromise: Promise<void> | null = null;
  private isCorePreloaded = false;

  // Streaming HTML5 <audio> pool for music tracks (preload="none" until needed)
  private musicElements = new Map<MusicSampleKey, HTMLAudioElement>();
  private desiredMusicKey: MusicSampleKey | null = null;
  private activeMusic: StreamingMusicChannel | null = null;
  private fadingMusic: StreamingMusicChannel[] = [];
  private musicFadeTimer: number | null = null;
  private lastFadeTickMs = 0;

  // Per-sound active voice pool (capped at max 4 simultaneous copies)
  private activeSfxVoices = new Map<SfxSampleKey, AudioBufferSourceNode[]>();
  private lastPlayedMs = new Map<string, number>();

  // Looping vehicle engine sound state
  private vehicleEngineWanted = false;
  private vehicleEngineSource: AudioBufferSourceNode | null = null;
  private vehicleEngineGain: GainNode | null = null;

  private dialogueDucked = false;

  public masterVolume = 0.85;
  public sfxVolume = 0.9;
  public musicVolume = 0.7;
  public musicMuted = false;
  public sfxMuted = false;
  public voiceEnabled = true;

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const master = ctx.createGain();
      const sfx = ctx.createGain();
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -8;
      comp.knee.value = 12;
      comp.ratio.value = 4;
      comp.attack.value = 0.005;
      comp.release.value = 0.12;

      sfx.connect(master);
      master.connect(comp);
      comp.connect(ctx.destination);

      this.masterGain = master;
      this.sfxBus = sfx;
      this.compressor = comp;
      this.applyGains();
      return ctx;
    } catch {
      return null;
    }
  }

  private getOrCreateMusicElement(key: MusicSampleKey, preload: 'none' | 'metadata' = 'none'): HTMLAudioElement {
    let el = this.musicElements.get(key);
    if (!el) {
      el = new Audio();
      el.preload = preload;
      el.loop = true;
      el.src = MUSIC_URLS[key];
      el.volume = 0;
      this.musicElements.set(key, el);
    } else if (preload === 'metadata' && el.preload === 'none') {
      el.preload = 'metadata';
    }
    return el;
  }

  private getTargetMusicVolume(): number {
    if (this.musicMuted) return 0;
    const duck = this.dialogueDucked ? 0.45 : 1.0;
    return Math.max(0, Math.min(1, this.masterVolume * this.musicVolume * MUSIC_MIX_SCALE * duck));
  }

  private applyStreamingVolumes(): void {
    const base = this.getTargetMusicVolume();
    if (this.activeMusic) {
      try {
        this.activeMusic.audio.volume = Math.max(0, Math.min(1, base * this.activeMusic.fade));
      } catch {
        // ignore volume clamp errors
      }
    }
    for (const ch of this.fadingMusic) {
      try {
        ch.audio.volume = Math.max(0, Math.min(1, base * ch.fade));
      } catch {
        // ignore
      }
    }
  }

  private ensureFadeTicker(): void {
    if (this.musicFadeTimer !== null || typeof window === 'undefined') return;
    this.lastFadeTickMs = performance.now();
    this.musicFadeTimer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, Math.max(0.005, (now - this.lastFadeTickMs) / 1000));
      this.lastFadeTickMs = now;

      let stillAnimating = false;
      const base = this.getTargetMusicVolume();

      if (this.activeMusic) {
        const ch = this.activeMusic;
        if (Math.abs(ch.fade - ch.targetFade) > 0.004) {
          const step = ch.fadeRate * dt;
          if (ch.fade < ch.targetFade) {
            ch.fade = Math.min(ch.targetFade, ch.fade + step);
          } else {
            ch.fade = Math.max(ch.targetFade, ch.fade - step);
          }
          stillAnimating = true;
        } else {
          ch.fade = ch.targetFade;
        }
        try {
          ch.audio.volume = Math.max(0, Math.min(1, base * ch.fade));
        } catch {
          // ignore
        }
      }

      for (let i = this.fadingMusic.length - 1; i >= 0; i--) {
        const ch = this.fadingMusic[i];
        const step = ch.fadeRate * dt;
        ch.fade = Math.max(0, ch.fade - step);
        try {
          ch.audio.volume = Math.max(0, Math.min(1, base * ch.fade));
        } catch {
          // ignore
        }
        if (ch.fade <= 0.004) {
          if (ch.stopOnZero) {
            try {
              ch.audio.pause();
            } catch {
              // ignore
            }
          }
          this.fadingMusic.splice(i, 1);
        } else {
          stillAnimating = true;
        }
      }

      if (!stillAnimating && this.fadingMusic.length === 0 && this.musicFadeTimer !== null) {
        window.clearInterval(this.musicFadeTimer);
        this.musicFadeTimer = null;
      }
    }, 30);
  }

  public unlock(): void {
    try {
      const ctx = this.ensureContext();
      const afterResume = () => {
        void this.decodeAnyPendingRaw();
        if (this.desiredMusicKey && !this.musicMuted) {
          if (!this.activeMusic || this.activeMusic.key !== this.desiredMusicKey) {
            this.crossfadeToMusic(this.desiredMusicKey, CROSSFADE_SEC);
          } else if (this.activeMusic.audio.paused) {
            void this.activeMusic.audio.play().catch(() => {});
          }
        }
        this.syncVehicleEngineState();
      };

      if (ctx && ctx.state === 'suspended') {
        void ctx
          .resume()
          .then(afterResume)
          .catch(() => afterResume());
      } else {
        afterResume();
      }
    } catch {
      // Ignore Web Audio unlock issues
    }
  }

  // Start-bundle audio loader:
  // - Loads all 34 tiny Lite SFX buffers (~520KB total, cached in Cache Storage)
  // - Prepares streaming metadata for title_theme ONLY (no full MP3 download/decode!)
  public preloadCoreAudio(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    if (this.isCorePreloaded) {
      const total = Object.keys(SFX_URLS).length + 1;
      onProgress?.(total, total);
      return Promise.resolve();
    }
    if (this.corePreloadPromise) {
      return this.corePreloadPromise;
    }

    const sfxEntries = Object.entries(SFX_URLS) as [SfxSampleKey, string][];
    const total = sfxEntries.length + 1; // 34 short SFX + title_theme streaming metadata
    let loaded = 0;

    const tick = () => {
      loaded += 1;
      onProgress?.(loaded, total);
    };

    const ctx = this.ensureContext();

    const fetchAndDecodeSfx = async (key: SfxSampleKey, url: string) => {
      try {
        const arr = await fetchCachedArrayBuffer(url);
        if (!arr) return;
        if (ctx) {
          try {
            const decoded = await ctx.decodeAudioData(arr.slice(0));
            this.sfxBuffers.set(key, decoded);
          } catch {
            this.pendingSfxRaw.set(key, arr);
          }
        } else {
          this.pendingSfxRaw.set(key, arr);
        }
      } catch {
        // Ignore single fetch failure so game startup never stalls
      } finally {
        tick();
      }
    };

    // Prepare title_theme streaming element metadata with a quick cap so startup never stalls
    const titleMetaPromise = new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        tick();
        resolve();
      };
      try {
        const titleEl = this.getOrCreateMusicElement('title_theme', 'metadata');
        if (titleEl.readyState >= 1) {
          finish();
          return;
        }
        const onReady = () => {
          titleEl.removeEventListener('loadedmetadata', onReady);
          titleEl.removeEventListener('canplay', onReady);
          titleEl.removeEventListener('error', onReady);
          finish();
        };
        titleEl.addEventListener('loadedmetadata', onReady, { once: true });
        titleEl.addEventListener('canplay', onReady, { once: true });
        titleEl.addEventListener('error', onReady, { once: true });
        titleEl.load();
        window.setTimeout(finish, 450);
      } catch {
        finish();
      }
    });

    this.corePreloadPromise = Promise.all([
      titleMetaPromise,
      ...sfxEntries.map(([key, url]) => fetchAndDecodeSfx(key, url)),
    ]).then(() => {
      this.isCorePreloaded = true;
      if (this.desiredMusicKey && !this.musicMuted) {
        if (!this.activeMusic || this.activeMusic.key !== this.desiredMusicKey) {
          this.crossfadeToMusic(this.desiredMusicKey, CROSSFADE_SEC);
        }
      }
    });

    return this.corePreloadPromise;
  }

  // Compatibility alias
  public preloadAllAudio(onProgress?: (loaded: number, total: number) => void): Promise<void> {
    return this.preloadCoreAudio(onProgress);
  }

  // Quietly warm a single music track in browser Cache Storage (for instant repeat visits & smooth level transitions)
  public async warmMusicTrack(key: MusicSampleKey): Promise<void> {
    try {
      this.getOrCreateMusicElement(key, 'metadata');
      await warmCacheUrl(MUSIC_URLS[key]);
    } catch {
      // ignore background warm errors
    }
  }

  public warmLevelMusic(levelId: number): void {
    const key = LEVEL_MUSIC_MAP[levelId];
    if (key) {
      void this.warmMusicTrack(key);
    }
  }

  private async decodeAnyPendingRaw(): Promise<void> {
    const ctx = this.ctx;
    if (!ctx) return;

    if (this.pendingSfxRaw.size > 0) {
      const entries = Array.from(this.pendingSfxRaw.entries());
      this.pendingSfxRaw.clear();
      for (const [key, raw] of entries) {
        try {
          const decoded = await ctx.decodeAudioData(raw.slice(0));
          this.sfxBuffers.set(key, decoded);
        } catch {
          // ignore
        }
      }
    }
  }

  private applyGains(): void {
    this.applyStreamingVolumes();
    if (!this.ctx || !this.masterGain || !this.sfxBus) return;
    try {
      const now = this.ctx.currentTime;
      if (!Number.isFinite(now)) return;
      const targetMaster = Math.max(0, Math.min(1, this.masterVolume));
      const targetSfx = this.sfxMuted ? 0 : Math.max(0, Math.min(1, this.sfxVolume));

      this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.02);
      this.sfxBus.gain.setTargetAtTime(targetSfx, now, 0.02);
    } catch {
      // Ignore transient Web Audio scheduling errors
    }
  }

  public setMixer(opts: {
    masterVolume: number;
    sfxVolume: number;
    musicVolume: number;
    musicMuted: boolean;
    sfxMuted: boolean;
    voiceEnabled: boolean;
  }): void {
    this.masterVolume = opts.masterVolume;
    this.sfxVolume = opts.sfxVolume;
    this.musicVolume = opts.musicVolume;
    this.musicMuted = opts.musicMuted;
    this.sfxMuted = opts.sfxMuted;
    this.voiceEnabled = opts.voiceEnabled;
    this.applyGains();

    if (this.musicMuted) {
      this.fadeOutActiveMusic(0.15);
    } else if (this.desiredMusicKey && (!this.activeMusic || this.activeMusic.key !== this.desiredMusicKey)) {
      this.crossfadeToMusic(this.desiredMusicKey, 0.5);
    } else if (this.activeMusic && this.activeMusic.audio.paused) {
      void this.activeMusic.audio.play().catch(() => {});
    }

    if (this.sfxMuted && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    this.syncVehicleEngineState();
  }

  public setDialogueDucking(ducked: boolean): void {
    if (this.dialogueDucked === ducked) return;
    this.dialogueDucked = ducked;
    this.applyGains();
  }

  // Kept as a no-op compatibility method; all old procedural synth ambience is removed!
  public setAmbience(_kind: AmbienceKind): void {
    // Intentionally empty: replaced by real level music & vehicle engine sample
  }

  public playBgm(track: BgmTrack, levelId = 1): void {
    let targetKey: MusicSampleKey | null = null;
    if (track === 'TITLE') {
      targetKey = 'title_theme';
    } else if (track === 'STAGE') {
      targetKey = LEVEL_MUSIC_MAP[levelId] ?? 'level1_market_street';
    } else if (track === 'BOSS' || track === 'FINAL_BOSS') {
      targetKey = 'boss_battle';
    } else {
      // NONE or VICTORY stops looping music cleanly (level_complete.mp3 plays for clear)
      targetKey = null;
    }

    if (targetKey === null) {
      this.stopBgm(0.35);
      return;
    }

    if (this.desiredMusicKey === targetKey && this.activeMusic?.key === targetKey) {
      if (!this.musicMuted && this.activeMusic.audio.paused) {
        void this.activeMusic.audio.play().catch(() => {});
      }
      return;
    }

    this.desiredMusicKey = targetKey;
    if (!this.musicMuted) {
      this.crossfadeToMusic(targetKey, CROSSFADE_SEC);
    }
  }

  public stopBgm(fadeSec = 0.25): void {
    this.desiredMusicKey = null;
    this.fadeOutActiveMusic(fadeSec);
  }

  private fadeOutActiveMusic(fadeSec: number): void {
    const cur = this.activeMusic;
    this.activeMusic = null;
    if (!cur) return;

    const dur = Math.max(0.05, fadeSec);
    cur.targetFade = 0;
    cur.fadeRate = Math.max(0.5, Math.max(0.05, cur.fade) / dur);
    cur.stopOnZero = true;
    this.fadingMusic.push(cur);
    this.ensureFadeTicker();
  }

  private crossfadeToMusic(targetKey: MusicSampleKey, fadeSec: number): void {
    if (this.activeMusic && this.activeMusic.key === targetKey) {
      if (this.activeMusic.audio.paused) {
        void this.activeMusic.audio.play().catch(() => {});
      }
      return;
    }

    // If targetKey is already fading out, reclaim it seamlessly instead of fighting itself!
    let reclaimed: StreamingMusicChannel | null = null;
    for (let i = this.fadingMusic.length - 1; i >= 0; i--) {
      if (this.fadingMusic[i].key === targetKey) {
        reclaimed = this.fadingMusic.splice(i, 1)[0];
        break;
      }
    }

    // Smoothly fade out previous track over fadeSec (1 second)
    this.fadeOutActiveMusic(fadeSec);

    try {
      const dur = Math.max(0.05, fadeSec);
      const audio = reclaimed ? reclaimed.audio : this.getOrCreateMusicElement(targetKey, 'metadata');
      audio.loop = true;

      if (!reclaimed) {
        try {
          if (audio.paused && audio.readyState >= 1) {
            audio.currentTime = 0;
          }
        } catch {
          // Ignore seek errors while metadata is still streaming
        }
      }

      const startFade = reclaimed ? reclaimed.fade : 0.02;
      const base = this.getTargetMusicVolume();
      audio.volume = Math.max(0, Math.min(1, base * startFade));

      const channel: StreamingMusicChannel = {
        key: targetKey,
        audio,
        fade: startFade,
        targetFade: 1.0,
        fadeRate: Math.max(0.5, (1.0 - startFade) / dur),
        stopOnZero: false,
      };
      this.activeMusic = channel;
      this.ensureFadeTicker();

      const playPromise = audio.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        void playPromise.catch(() => {
          // Browser autoplay policy blocked until user gesture; unlock() will resume automatically
        });
      }
    } catch {
      // Never let music start interrupt gameplay
    }
  }

  // Looping tank / XO slug vehicle engine sound
  public setVehicleEngineActive(active: boolean): void {
    if (this.vehicleEngineWanted === active) return;
    this.vehicleEngineWanted = active;
    this.syncVehicleEngineState();
  }

  private syncVehicleEngineState(): void {
    const shouldPlay =
      this.vehicleEngineWanted &&
      !this.sfxMuted &&
      Boolean(this.ctx) &&
      this.ctx?.state === 'running' &&
      this.sfxBuffers.has('vehicle_engine');

    if (shouldPlay) {
      if (!this.vehicleEngineSource && this.ctx && this.sfxBus) {
        const buffer = this.sfxBuffers.get('vehicle_engine');
        if (!buffer) return;
        try {
          const now = this.ctx.currentTime;
          const src = this.ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;

          const gain = this.ctx.createGain();
          gain.gain.setValueAtTime(0.001, now);
          gain.gain.linearRampToValueAtTime(0.24, now + 0.25);

          src.connect(gain);
          gain.connect(this.sfxBus);
          src.start(now);

          this.vehicleEngineSource = src;
          this.vehicleEngineGain = gain;
        } catch {
          this.vehicleEngineSource = null;
          this.vehicleEngineGain = null;
        }
      }
    } else if (this.vehicleEngineSource && this.vehicleEngineGain && this.ctx) {
      const src = this.vehicleEngineSource;
      const gain = this.vehicleEngineGain;
      this.vehicleEngineSource = null;
      this.vehicleEngineGain = null;
      try {
        const now = this.ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(Math.max(0.001, gain.gain.value), now);
        gain.gain.linearRampToValueAtTime(0.0001, now + 0.14);
        src.stop(now + 0.16);
        src.onended = () => {
          try {
            src.disconnect();
            gain.disconnect();
          } catch {
            // ignore
          }
        };
      } catch {
        try {
          src.stop();
        } catch {
          // ignore
        }
      }
    }
  }

  public playSfx(kind: SfxKind): void {
    if (this.sfxMuted) return;
    const spec = SFX_MAP[kind];
    if (!spec) return;

    const nowMs = performance.now();
    if (spec.minIntervalMs && spec.minIntervalMs > 0) {
      const rateKey = `${spec.sample}:${kind}`;
      const prev = this.lastPlayedMs.get(rateKey) ?? 0;
      if (nowMs - prev < spec.minIntervalMs) return;
      this.lastPlayedMs.set(rateKey, nowMs);
    }

    this.playSample(spec.sample, spec.volume ?? 0.85, Boolean(spec.pitchRandom));

    // After heavy MG bursts, subtly play shell casing clinks at low volume!
    if (kind === 'HMG' || kind === 'HMG_BURST') {
      window.setTimeout(() => {
        if (!this.sfxMuted) {
          this.playSample('shell_casing', 0.22, true);
        }
      }, 170);
    }
  }

  public playSample(sample: SfxSampleKey, volume = 0.85, pitchRandom = false): void {
    if (this.sfxMuted) return;
    try {
      const ctx = this.ensureContext();
      if (!ctx || !this.sfxBus) return;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      const buffer = this.sfxBuffers.get(sample);
      if (!buffer) return;

      // Enforce max 4 simultaneous voices per sound so rapid fire never clips or gets muddy
      let voices = this.activeSfxVoices.get(sample);
      if (!voices) {
        voices = [];
        this.activeSfxVoices.set(sample, voices);
      }
      while (voices.length >= MAX_VOICES_PER_SFX) {
        const oldest = voices.shift();
        if (oldest) {
          try {
            oldest.stop();
            oldest.disconnect();
          } catch {
            // ignore already-ended voice
          }
        }
      }

      const src = ctx.createBufferSource();
      src.buffer = buffer;
      if (pitchRandom) {
        // Subtle pitch variation between 0.92 and 1.08 so gunshots, hits & explosions stay lively
        src.playbackRate.value = 0.92 + Math.random() * 0.16;
      }

      const gain = ctx.createGain();
      gain.gain.value = Math.max(0.01, Math.min(1.2, volume));

      src.connect(gain);
      gain.connect(this.sfxBus);
      voices.push(src);

      src.onended = () => {
        const list = this.activeSfxVoices.get(sample);
        if (list) {
          const idx = list.indexOf(src);
          if (idx !== -1) list.splice(idx, 1);
        }
        try {
          src.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };

      src.start(ctx.currentTime);
    } catch {
      // Never allow SFX errors to interrupt gameplay
    }
  }

  public announce(phrase: string): void {
    if (!this.voiceEnabled || this.sfxMuted) return;
    try {
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.rate = 1.25;
        utter.pitch = 0.72;
        utter.volume = Math.min(1, this.masterVolume * this.sfxVolume * 0.8);
        window.speechSynthesis.speak(utter);
      }
    } catch {
      // Ignore speech restrictions
    }
  }
}

export const soundEngine = new SoundEngine();

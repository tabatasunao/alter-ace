import type { AudioEngine } from '../audio/AudioEngine';
import type { Catalog } from '../data/catalog';
import { playVolumes, sanitizeSettings, unmuteOnVolumeChange, type Settings, type SettingsStore } from '../game/settings';
import { detectLocale, getLocale, setLocale, t, type Locale } from '../i18n';
import { applyStaticText } from '../i18n/static';
import { KeyMap } from '../input/keymap';
import type { CanvasRenderer } from '../render/CanvasRenderer';
import type { Minimap } from '../render/Minimap';
import { readPalette } from '../render/palette';
import { CANVAS_TEXT_KEYS } from '../render/painters/effectPainters';
import type { HangarView } from '../ui/HangarView';
import type { LanguagePicker } from '../ui/LanguagePicker';
import type { PauseView } from '../ui/PauseView';
import type { SoundControlView } from '../ui/SoundControlView';

/** What the settings apply to. */
export interface SettingsTargets {
  readonly renderer: Pick<CanvasRenderer, 'setPalette' | 'setFeel' | 'previewFeel'>;
  readonly minimap: Pick<Minimap, 'setPalette'>;
  readonly audio: Pick<AudioEngine, 'setVolumes' | 'play'>;
  readonly soundControls: readonly Pick<SoundControlView, 'render'>[];
  readonly languagePicker: Pick<LanguagePicker, 'render'>;
  readonly hangar: Pick<HangarView, 'render' | 'renderKeys'>;
  readonly pause: Pick<PauseView, 'setKeys'>;
}

/**
 * The player's settings: loads and saves them, and applies them (language, screen feel, volumes,
 * HUD size, key bindings). It loads at once and sets the language, so views built afterwards come
 * up in it; `attach` hands it what to apply to.
 */
export class SettingsController {
  private current: Settings;
  private map: KeyMap;
  /** The key bindings the key map and key lists were last built from (JSON). */
  private appliedKeys = '';
  private targets: SettingsTargets | null = null;

  constructor(
    private readonly store: SettingsStore,
    private readonly catalog: () => Catalog,
  ) {
    this.current = sanitizeSettings(store.load(), catalog().loadout.slots);
    this.map = this.buildKeyMap();
    setLocale(this.wantedLocale());
  }

  get settings(): Settings {
    return this.current;
  }

  get keymap(): KeyMap {
    return this.map;
  }

  /** Connects what the settings apply to, and applies them all. */
  attach(targets: SettingsTargets): void {
    this.targets = targets;
    this.applyLocale();
    this.apply();
  }

  /** Takes changed settings: cleans, saves and applies them. `preview` flashes the new screen feel. */
  change(settings: Settings, preview: boolean): void {
    const sfx = this.current.sfx;
    this.current = unmuteOnVolumeChange(this.current, sanitizeSettings(settings, this.catalog().loadout.slots));
    this.store.save(this.current);
    this.apply();
    if (preview) this.targets?.renderer.previewFeel();
    if (this.current.sfx !== sfx) this.targets?.audio.play('uiSelect'); // a sample at the new volume
  }

  /** New tuning data: re-cleans the settings for it (the hardpoint count may differ) and applies them. */
  reload(): void {
    this.current = sanitizeSettings(this.current, this.catalog().loadout.slots);
    this.apply();
  }

  /** The language the settings ask for, or the browser's. */
  private wantedLocale(): Locale {
    return this.current.locale ?? detectLocale(navigator.languages?.length ? navigator.languages : [navigator.language]);
  }

  /** Switches the interface language: fixed text, the hangar, the language picker and the canvas fonts. */
  private applyLocale(): void {
    const x = this.targets;
    setLocale(this.wantedLocale());
    applyStaticText();
    if (!x) return;
    const palette = readPalette();
    x.renderer.setPalette(palette);
    x.minimap.setPalette(palette);
    x.languagePicker.render(getLocale());
    x.hangar.render();
    // Canvas text doesn't load web fonts by itself: ask for the callout glyphs up front (with the digits a count shows).
    const sample = CANVAS_TEXT_KEYS.map((k) => t(k, { n: 1234567890 })).join('');
    document.fonts?.load(`700 16px ${palette.fontDisplay}`, sample).catch(() => {});
  }

  /**
   * Applies the settings. The key map and every key list are rebuilt only when the bindings or the
   * language changed (a slider drag changes neither).
   */
  private apply(): void {
    const x = this.targets;
    if (!x) return;
    const s = this.current;
    const localeChanged = this.wantedLocale() !== getLocale();
    if (localeChanged) this.applyLocale();
    x.renderer.setFeel({ shake: s.shake, flash: s.flash });
    const v = playVolumes(s);
    x.audio.setVolumes(v.sfx, v.music);
    for (const c of x.soundControls) c.render(s);
    document.documentElement.style.setProperty('--hud-scale', String(s.hudScale));
    const keys = JSON.stringify(s.keys);
    if (localeChanged || keys !== this.appliedKeys) {
      this.appliedKeys = keys;
      this.map = this.buildKeyMap();
      x.hangar.renderKeys();
      x.pause.setKeys(this.map, this.catalog().loadout.slots);
    }
  }

  private buildKeyMap(): KeyMap {
    return new KeyMap(this.current.keys, this.catalog().aimModes.map((m) => m.key));
  }
}

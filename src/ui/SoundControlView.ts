import type { Settings } from '../game/settings';
import { t } from '../i18n';

const SPEAKER = '<path d="M2 6h3l4-3.5v11L5 10H2z"/>';
const WAVES = '<path d="M11.5 5.5a3.5 3.5 0 0 1 0 5M13.5 3.5a6.5 6.5 0 0 1 0 9"/>';
const CROSS = '<path d="M11.5 6l4 4M15.5 6l-4 4"/>';
const SLIDERS = '<path d="M3 4h10M3 8h10M3 12h10"/><circle cx="6" cy="4" r="1.6"/><circle cx="11" cy="8" r="1.6"/><circle cx="7" cy="12" r="1.6"/>';

const icon = (paths: string) =>
  `<svg viewBox="0 0 17 16" width="16" height="15" fill="none" stroke="currentColor" stroke-width="1.3" aria-hidden="true">${paths}</svg>`;

/**
 * The on-screen sound control, in the hangar and the battle HUD: a speaker button that mutes and
 * unmutes, and a button that opens the effect and music volume sliders. Its buttons stay out of the
 * tab order in battle, where Space and Enter belong to the game.
 */
export class SoundControlView {
  private readonly mute: HTMLButtonElement;
  private readonly open: HTMLButtonElement;
  private readonly pop: HTMLElement;
  private readonly sliders: Record<'sfx' | 'music', { input: HTMLInputElement; label: HTMLElement; out: HTMLElement }>;

  constructor(
    private readonly root: HTMLElement,
    actions: { onMute: (muted: boolean) => void; onVolume: (patch: Partial<Pick<Settings, 'sfx' | 'music'>>) => void },
    inBattle: boolean,
  ) {
    const tab = inBattle ? ' tabindex="-1"' : '';
    root.innerHTML =
      `<button type="button" class="hbtn sound-mute"${tab}></button>` +
      `<button type="button" class="hbtn sound-open"${tab} aria-expanded="false">${icon(SLIDERS)}</button>` +
      `<div class="sound-pop" hidden>` +
      ['sfx', 'music'].map((k) => `<label class="sound-row" data-k="${k}"><span></span><input type="range" min="0" max="100" step="10"${tab}><output></output></label>`).join('') +
      `</div>`;
    this.mute = root.querySelector('.sound-mute')!;
    this.open = root.querySelector('.sound-open')!;
    this.pop = root.querySelector('.sound-pop')!;
    const row = (k: 'sfx' | 'music') => {
      const el = root.querySelector<HTMLElement>(`.sound-row[data-k="${k}"]`)!;
      return { input: el.querySelector('input')!, label: el.querySelector('span')!, out: el.querySelector('output')! };
    };
    this.sliders = { sfx: row('sfx'), music: row('music') };

    this.mute.addEventListener('click', () => actions.onMute(this.mute.getAttribute('aria-pressed') !== 'true'));
    this.open.addEventListener('click', () => this.setOpen(this.open.getAttribute('aria-expanded') !== 'true'));
    for (const k of ['sfx', 'music'] as const) {
      const { input } = this.sliders[k];
      input.addEventListener('input', () => actions.onVolume({ [k]: Number(input.value) / 100 }));
      // In battle, give the keys back to the game once the slider is let go.
      if (inBattle) input.addEventListener('change', () => input.blur());
    }
    document.addEventListener('pointerdown', (e) => {
      if (this.open.getAttribute('aria-expanded') === 'true' && !root.contains(e.target as Node)) this.setOpen(false);
    });
  }

  /** Shows the current settings, in the current language. */
  render(s: Settings): void {
    this.mute.innerHTML = icon(SPEAKER + (s.muted ? CROSS : WAVES));
    this.mute.setAttribute('aria-pressed', String(s.muted));
    this.mute.classList.toggle('on', s.muted);
    this.mute.title = this.mute.ariaLabel = s.muted ? t('sound.unmute') : t('sound.mute');
    this.open.title = this.open.ariaLabel = t('sound.volume');
    this.pop.ariaLabel = t('sound.volume');
    for (const k of ['sfx', 'music'] as const) {
      const { input, label, out } = this.sliders[k];
      const pct = Math.round(s[k] * 100);
      label.textContent = k === 'sfx' ? t('sound.sfx') : t('sound.music');
      input.value = String(pct);
      out.textContent = `${pct}%`;
    }
    this.root.classList.toggle('muted', s.muted);
  }

  private setOpen(open: boolean): void {
    this.pop.hidden = !open;
    this.open.setAttribute('aria-expanded', String(open));
  }
}

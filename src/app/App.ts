import { randomSeed, SeededRandom } from '../core/random';
import { VariableStep } from '../core/timestep';
import type { Catalog } from '../data/catalog';
import { FIRST_SORTIE, learn, recordSortie, sanitizeCareer, TUTORIAL_DONE, type Career, type CareerStore, type SortieRecord } from '../game/career';
import { LoadoutEditor, sanitizeLoadout } from '../game/loadout';
import type { LoadoutStore } from '../game/loadoutStore';
import { snapshotSortie, type SortieSnapshot } from '../game/snapshot';
import { actionList, defaultSettings, type Settings, type SettingsStore } from '../game/settings';
import { offersSortieAgain, type SortieMode } from '../game/sortie';
import { SoundControlView } from '../ui/SoundControlView';
import type { CommandSink, InputMode } from '../input/commands';
import { bindWheelZoom, combineMoveInputs } from '../input/combine';
import { KeyboardInput } from '../input/KeyboardInput';
import { TouchJoystick } from '../input/TouchJoystick';
import { CanvasRenderer } from '../render/CanvasRenderer';
import { EffectLayer } from '../render/layers/EffectLayer';
import { GridLayer } from '../render/layers/GridLayer';
import { GroundLayer } from '../render/layers/GroundLayer';
import { ImpactFlashLayer } from '../render/layers/ImpactFlashLayer';
import { JoystickLayer } from '../render/layers/JoystickLayer';
import { PlayerLayer } from '../render/layers/PlayerLayer';
import { ShotLayer } from '../render/layers/ShotLayer';
import { SightLineLayer } from '../render/layers/SightLineLayer';
import { ThreatLayer } from '../render/layers/ThreatLayer';
import { UnitLayer } from '../render/layers/UnitLayer';
import { Minimap } from '../render/Minimap';
import { readPalette } from '../render/palette';
import type { MoveInput } from '../sim/input';
import { battlePipeline, demoPipeline, tutorialPipeline } from '../sim/pipelines';
import { PlayerCommands } from '../sim/PlayerCommands';
import { createBattleWorld, createDemoWorld, createFollowUpWorld, createTutorialWorld } from '../sim/scenarios';
import type { Simulation } from '../sim/System';
import type { World } from '../sim/World';
import { BannerView } from '../ui/BannerView';
import { LaunchView } from '../ui/LaunchView';
import { byId, showFatalError } from '../ui/dom';
import { HangarView } from '../ui/HangarView';
import { KeyPromptView } from '../ui/KeyPromptView';
import { MissionFlashView } from '../ui/MissionFlashView';
import { ObjectiveView } from '../ui/ObjectiveView';
import { HudView } from '../ui/HudView';
import { OptionsView } from '../ui/OptionsView';
import { LanguagePicker } from '../ui/LanguagePicker';
import { PauseView } from '../ui/PauseView';
import { ResultView } from '../ui/ResultView';
import { TutorialOverlay } from '../ui/TutorialOverlay';
import { t, tm } from '../i18n';
import { dataText } from '../i18n/data';
import { holdForLaunch, launchAce } from '../sim/launch';
import { AudioEngine } from '../audio/AudioEngine';
import { BattleAudio } from '../audio/BattleAudio';
import { GameLoop } from './GameLoop';
import { inputModeFor, type Screen } from './screen';
import { SettingsController } from './SettingsController';

/** How long the first-mission title stays on screen (matches its CSS animation). */
const MISSION_FLASH_SECONDS = 2.6;

/** After the result card appears, confirm is ignored this long, so mashing through a defeat doesn't relaunch at once. */
const RESULT_GUARD_MS = 450;

export interface AppOptions {
  catalog: Catalog;
  store: LoadoutStore;
  /** Best scores and weapon kills across sorties. */
  career: CareerStore;
  /** Screen feel, HUD size and key bindings. */
  settings: SettingsStore;
  /** Fixed battle seed (from ?seed=) for reproducible sorties; random when undefined. */
  seed?: number;
}

/**
 * Composition root and screen flow (hangar → launch → battle → result). Owns the current world and
 * wires sim events to the views. Implements CommandSink so input devices can drive the ace.
 */
export class App implements CommandSink {
  private catalog: Catalog;
  private editor: LoadoutEditor;
  private world: World | null = null;
  private sim: Simulation | null = null;
  private commands: PlayerCommands | null = null;
  /** The screen the player is on; input modes follow it. */
  private screen: Screen = 'hangar';
  private resultTimer = 0;
  private career: Career;
  /** Until when the result card ignores confirm (so mashing doesn't retry by accident). */
  private resultGuardUntil = 0;
  /** Where the options card was opened from. */
  private optionsFrom: 'hangar' | 'pause' | null = null;
  /** The finished sortie as it ended, and its career record, for the result card. */
  private lastSortie: SortieSnapshot | null = null;
  private lastRecord: SortieRecord | null = null;
  /** What the last launch started, so Restart repeats it. */
  private lastMode: SortieMode = 'battle';
  /** The player has touched the screen (touch wording in the tutorial, no key caps). */
  private touch = false;

  private readonly store: LoadoutStore;
  private readonly careerStore: CareerStore;
  private readonly settings: SettingsController;
  private readonly seed: number | undefined;
  private readonly renderer: CanvasRenderer;
  private readonly minimap: Minimap;
  private readonly keyboard: KeyboardInput;
  private readonly joystick: TouchJoystick;
  private readonly moveInput: MoveInput;
  private readonly hangar: HangarView;
  private readonly hud: HudView;
  private readonly tutorialOverlay: TutorialOverlay;
  private readonly missionFlash: MissionFlashView;
  private readonly result: ResultView;
  private readonly pause: PauseView;
  private readonly banner: BannerView;
  private readonly options: OptionsView;
  private readonly launchView: LaunchView;
  private readonly audio = new AudioEngine(import.meta.env.BASE_URL);
  private readonly battleAudio = new BattleAudio(this.audio);
  private readonly loop: GameLoop;

  constructor(options: AppOptions) {
    this.catalog = options.catalog;
    this.store = options.store;
    this.careerStore = options.career;
    this.career = sanitizeCareer(this.careerStore.load());
    // Loads the settings and sets the language, so the views below are built in it.
    this.settings = new SettingsController(options.settings, () => this.catalog);
    this.seed = options.seed;
    this.editor = new LoadoutEditor(this.catalog, sanitizeLoadout(this.store.load(), this.catalog));

    const keys = () => this.settings.keymap;
    const change = (patch: Partial<Settings>) => this.settings.change({ ...this.settings.settings, ...patch }, false);
    const palette = readPalette();
    const canvas = byId<HTMLCanvasElement>('world');
    const markTouch = () => {
      this.touch = true;
      document.body.classList.add('touch');
    };

    this.joystick = new TouchJoystick(canvas, () => this.commands?.canAct ?? false, markTouch);
    this.keyboard = new KeyboardInput(this, keys);
    this.moveInput = combineMoveInputs([this.keyboard, this.joystick]);
    bindWheelZoom(canvas, this);

    this.renderer = new CanvasRenderer(
      canvas,
      palette,
      [new GridLayer(), new GroundLayer(), new UnitLayer(), new SightLineLayer(), new ShotLayer(), new EffectLayer(), new PlayerLayer()],
      [new ImpactFlashLayer(), new ThreatLayer(), new JoystickLayer(this.joystick)],
    );
    this.minimap = new Minimap(byId('minimap'), palette, () => this.renderer.pixelRatio, () => this.renderer.viewport);

    this.hangar = new HangarView(
      byId('hangar'),
      { catalog: this.catalog, editor: this.editor, career: () => this.career, keys },
      () => this.store.save(this.editor.value),
      () => this.launch(),
      () => this.openOptions('hangar'),
      () => this.startSortie('tutorial'),
    );
    this.hud = new HudView(byId('hud'), this, keys);
    this.tutorialOverlay = new TutorialOverlay(new ObjectiveView(byId('objective')), new KeyPromptView(byId('keyPrompt'), byId('stageCount')), {
      keys,
      keyboard: this.keyboard,
      viewport: () => this.renderer.viewport,
      touch: () => this.touch,
    });
    this.missionFlash = new MissionFlashView(byId('missionFlash'), MISSION_FLASH_SECONDS);
    this.result = new ResultView(byId('result'), { onAgain: () => this.launch(), onHangar: () => this.toHangar() }, keys);
    this.pause = new PauseView(byId('pause'), {
      onResume: () => this.togglePause(false),
      onRestart: () => this.startSortie(this.lastMode),
      onOptions: () => this.openOptions('pause'),
      onAbandon: () => this.toHangar(),
    });
    this.banner = new BannerView(byId('banner'), () => this.catalog.battle.timing.bannerDuration);
    this.options = new OptionsView(
      byId('options'),
      {
        settings: () => this.settings.settings,
        actions: () => actionList(this.catalog.loadout.slots),
        defaults: () => defaultSettings(this.catalog.loadout.slots),
      },
      { onChange: (s, preview) => this.settings.change(s, preview), onClose: () => this.closeOptions() },
    );
    this.launchView = new LaunchView(byId('launch'));
    const sound = { onMute: (muted: boolean) => change({ muted }), onVolume: (patch: Partial<Pick<Settings, 'sfx' | 'music'>>) => change(patch) };
    this.settings.attach({
      renderer: this.renderer,
      minimap: this.minimap,
      audio: this.audio,
      soundControls: [new SoundControlView(byId('soundHangar'), sound, false), new SoundControlView(byId('soundHud'), sound, true)],
      languagePicker: new LanguagePicker(byId('langPick'), (locale) => change({ locale })),
      hangar: this.hangar,
      pause: this.pause,
    });

    // Browsers allow audio only after a click or key press (touch screens: when the finger lifts). Buttons click (unless data-sound="none").
    const unlockAudio = () => this.audio.unlock();
    for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, unlockAudio, { passive: true });
    document.addEventListener('click', (e) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (b && !b.closest('[data-sound="none"]')) this.audio.play('uiClick');
    });

    // Leaving the tab or the window pauses the sortie (and the audio, while the tab is hidden).
    document.addEventListener('visibilitychange', () => {
      const mode = this.inputMode();
      if (document.hidden && (mode === 'playing' || mode === 'paused')) this.togglePause(true);
      if (document.hidden) this.audio.suspend();
      else this.audio.resume();
    });
    window.addEventListener('blur', () => {
      if (this.inputMode() === 'playing') this.togglePause(true);
    });
    window.addEventListener('touchstart', markTouch, { once: true, passive: true });

    this.loop = new GameLoop(
      new VariableStep(this.catalog.battle.timing.maxFrameDt),
      (dt) => this.update(dt),
      () => this.render(),
      (err, fatal) => {
        // The first failing frame is logged and the game goes on; a frame that keeps failing shows the error box.
        if (fatal) showFatalError('ALTER stopped with an error.', err);
        else console.error('[frame]', err);
      },
    );
  }

  start(): void {
    this.audio.playMusic('hangar');
    this.hangar.render();
    this.startDemo();
    this.loop.start();
  }

  /** Swaps in re-loaded tuning data. Applies now in the hangar, otherwise from the next sortie. */
  setCatalog(catalog: Catalog): void {
    this.catalog = catalog;
    this.settings.reload();
    this.editor = new LoadoutEditor(catalog, this.editor.value);
    this.hangar.setModel({ catalog, editor: this.editor, career: () => this.career, keys: () => this.settings.keymap });
    if (this.screen === 'hangar') {
      this.hangar.render();
      this.startDemo();
    }
  }

  /** The live world, for debugging from the console (exposed as `alter` in dev builds). */
  debugWorld(): World | null {
    return this.world;
  }

  // ---------- CommandSink ----------

  inputMode(): InputMode {
    return inputModeFor(this.screen, this.options.open);
  }

  selectSlot(index: number): void {
    this.commands?.selectSlot(index);
  }

  setAimIndex(index: number): void {
    this.commands?.setAim(index);
  }

  cycleAim(delta: number): void {
    this.commands?.cycleAim(delta);
  }

  dash(): void {
    this.commands?.dash();
  }

  superRelease(): void {
    this.commands?.superRelease();
  }

  reload(): void {
    this.commands?.reload();
  }

  zoomBy(factor: number): void {
    this.commands?.zoomBy(factor);
  }

  confirm(): void {
    switch (this.screen) {
      case 'launch':
        return this.launchView.skip();
      case 'hangar':
        return this.hangar.firstVisit ? this.startSortie('tutorial') : this.launch();
      case 'ended':
        clearTimeout(this.resultTimer);
        return this.showResult(this.world!);
      case 'result':
        if (performance.now() >= this.resultGuardUntil && offersSortieAgain(this.lastMode)) this.launch();
        return;
    }
  }

  back(): void {
    if (this.screen === 'result' || (this.screen === 'ended' && this.world?.mode === 'tutorial')) {
      this.toHangar();
    } else if (this.screen === 'ended') {
      clearTimeout(this.resultTimer);
      this.showResult(this.world!);
    }
  }

  togglePause(force?: boolean): void {
    const w = this.world;
    if (!w || (this.screen !== 'battle' && this.screen !== 'paused')) return;
    w.status.paused = force ?? !w.status.paused;
    this.screen = w.status.paused ? 'paused' : 'battle';
    this.pause.setVisible(w.status.paused);
    this.audio.duckMusic(w.status.paused);
    this.resetInput();
  }

  // ---------- Screen flow ----------

  private launch(): void {
    this.startSortie('battle');
  }

  /**
   * Starts a sortie or the tutorial mission with the current loadout, through the launch sequence.
   * The battle that follows the tutorial starts at once, without it.
   */
  private startSortie(mode: SortieMode): void {
    if (!this.editor.check().ok) {
      this.hangar.denyLaunch();
      this.audio.play('uiDeny');
      return;
    }
    this.audio.play('uiConfirm');
    if (mode !== 'tutorial') this.learnControl(FIRST_SORTIE);
    this.lastMode = mode;
    this.audio.playMusic('battle');
    this.audio.duckMusic(false);
    this.store.save(this.editor.value);
    clearTimeout(this.resultTimer);
    this.hangar.hide();
    this.result.hide();
    this.pause.setVisible(false);
    const world = this.startBattle(mode);
    this.tutorialOverlay.clear();
    this.missionFlash.hide();
    this.hud.setTutorial(mode === 'tutorial');
    this.hud.build(world);
    if (mode === 'afterTutorial') return this.beginBattle(world);
    this.hud.hide();
    this.playLaunch(world);
  }

  /**
   * The launch sequence: the battle holds with the camera close on the ace while the ALTER's name
   * and specs show; at LAUNCH the ace boosts off and the camera eases back; then the HUD comes up.
   */
  private playLaunch(world: World): void {
    const P = world.player!;
    this.screen = 'launch';
    holdForLaunch(world);
    this.audio.play('launchRumble');
    this.launchView.play(
      { frame: P.frame, gear: P.slots.map((s) => dataText.weaponName(s.def)) },
      () => {
        launchAce(world);
        this.audio.play('launchGo');
      },
      () => {
        if (this.world === world) this.beginBattle(world);
      },
    );
  }

  /** The HUD comes up and, in a sortie, the start banner (after the tutorial: the first-mission title). */
  private beginBattle(world: World): void {
    this.screen = 'battle';
    this.hud.show();
    this.hud.update(world);
    this.minimap.draw(world);
    if (this.lastMode === 'afterTutorial') this.missionFlash.show(t('mission.first'));
    else if (world.mode === 'battle') this.banner.show(t('banner.sortieStart'), 'good');
    // Leaving the tab or the window during the launch (or the wait after the tutorial) pauses nothing then: pause now.
    if (document.hidden || !document.hasFocus()) this.togglePause(true);
  }

  private toHangar(): void {
    clearTimeout(this.resultTimer);
    this.result.hide();
    this.pause.setVisible(false);
    this.hud.hide();
    this.hangar.show();
    this.hangar.render();
    this.audio.duckMusic(false);
    this.audio.playMusic('hangar');
    this.startDemo();
  }

  private showResult(world: World): void {
    if (this.screen !== 'ended') return;
    // After the tutorial there is no result card: the follow-up battle starts.
    if (world.mode === 'tutorial') return this.startSortie('afterTutorial');
    if (!this.lastRecord || !this.lastSortie) return;
    this.screen = 'result';
    this.resultGuardUntil = performance.now() + RESULT_GUARD_MS;
    this.hud.hide();
    this.result.show(world, this.lastSortie, this.lastRecord, offersSortieAgain(this.lastMode));
  }

  // ---------- Options ----------

  private openOptions(from: 'hangar' | 'pause'): void {
    this.optionsFrom = from;
    if (from === 'pause') this.pause.setVisible(false);
    this.resetInput();
    this.options.show();
  }

  private closeOptions(): void {
    const from = this.optionsFrom;
    this.optionsFrom = null;
    if (from === 'pause' && this.screen === 'paused') this.pause.setVisible(true);
  }

  // ---------- Career ----------

  /** Remembers that the player has done something for the first time (a control, the first launch). */
  private learnControl(id: string): void {
    const next = learn(this.career, id);
    if (next === this.career) return;
    this.career = next;
    this.careerStore.save(next);
  }

  /** Adds a finished sortie to the career (weapon kills, best score) and saves it. */
  private recordCareer(sortie: SortieSnapshot): SortieRecord {
    const { stats } = sortie;
    const record = recordSortie(
      this.career,
      {
        enemies: stats.enemyTotal,
        killsBy: stats.killsBy,
        score: sortie.rating?.score ?? null,
        progress: 1 - sortie.enemiesLeft / Math.max(1, stats.enemyTotal),
      },
      this.catalog.loadout.medals,
    );
    this.career = record.career;
    this.careerStore.save(record.career);
    return record;
  }

  // ---------- Worlds ----------

  private startBattle(mode: SortieMode): World {
    const seed = this.seed ?? randomSeed();
    const random = new SeededRandom(seed);
    const setup = this.editor.setup;
    const viewport = this.renderer.viewport;
    const prev = this.world?.player ? this.world : null;
    const world =
      mode === 'tutorial'
        ? createTutorialWorld(this.catalog, random, setup, viewport)
        : mode === 'afterTutorial' && prev
          ? createFollowUpWorld(this.catalog, random, setup, viewport, prev, prev.mode === 'tutorial')
          : createBattleWorld(this.catalog, random, setup, viewport);
    // The battle runs on behind the result card; after the end banner, its banners stay quiet.
    let ended = false;
    world.events.on('banner', ({ msg, tone, minor }) => {
      if (ended) return;
      this.banner.show(tm(msg), tone, minor);
      if (tone) this.audio.play(tone === 'good' ? 'bannerGood' : 'bannerWarn');
    });
    world.events.on('actionDenied', ({ action }) => {
      this.hud.denyAction(action);
      this.audio.play('uiDeny');
    });
    world.events.on('battleEnded', () => {
      ended = true;
      if (this.world === world) this.screen = 'ended';
      this.resetInput();
      this.audio.playMusic(world.status.win ? 'victory' : null);
      if (!world.status.win) this.audio.play('defeat');
      // The tutorial mission is practice: it counts toward no career record.
      if (world.mode === 'tutorial') this.learnControl(TUTORIAL_DONE);
      else {
        this.lastSortie = snapshotSortie(world);
        this.lastRecord = this.recordCareer(this.lastSortie);
      }
      const delay = world.mode === 'tutorial' ? this.catalog.armies.tutorial.followUp.delay : this.catalog.battle.timing.resultDelay;
      this.resultTimer = window.setTimeout(() => {
        if (this.world === world) this.showResult(world);
      }, delay * 1000);
    });
    this.world = world;
    this.sim = mode === 'tutorial' ? tutorialPipeline(this.moveInput) : battlePipeline(this.moveInput);
    this.commands = new PlayerCommands(world);
    console.info(`[battle] seed ${seed} (add ?seed=${seed} to the URL to replay this deployment)`);
    return world;
  }

  /** The hangar's AI skirmish (a new one when it runs out). */
  private startDemo(): void {
    const world = createDemoWorld(this.catalog, new SeededRandom(randomSeed()), this.renderer.viewport);
    world.events.on('demoExhausted', () => this.startDemo());
    this.screen = 'hangar';
    this.world = world;
    this.sim = demoPipeline();
    this.commands = null;
  }

  private resetInput(): void {
    this.keyboard.reset();
    this.joystick.reset();
  }

  // ---------- Frame ----------

  private update(dt: number): void {
    if (this.world && this.sim && !this.world.status.paused) this.sim.step(this.world, dt);
  }

  private render(): void {
    const world = this.world;
    this.renderer.render(world);
    if (world && !world.isDemo) {
      // The minimap is part of the HUD: drawn only while it shows.
      if (this.hud.visible) {
        this.minimap.draw(world);
        this.hud.update(world);
        this.tutorialOverlay.update(world);
      }
      const halfWidth = this.renderer.viewport.width / 2 / world.camera.zoom;
      this.battleAudio.update(world, { x: world.camera.x, y: world.camera.y, halfWidth });
    }
  }
}

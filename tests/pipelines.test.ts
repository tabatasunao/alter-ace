import { describe, expect, it } from 'vitest';
import { NO_INPUT } from '../src/sim/input';
import { battlePipeline, demoPipeline, tutorialPipeline } from '../src/sim/pipelines';
import type { Simulation } from '../src/sim/System';

const names = (sim: Simulation) => sim.systems.map((s) => s.constructor.name);

describe('pipelines', () => {
  it('runs the battle systems in order', () => {
    expect(names(battlePipeline(NO_INPUT))).toEqual([
      'GridSystem',
      'SeparationSystem',
      'CentroidSystem',
      'AuraSystem',
      'HealSystem',
      'ShieldSystem',
      'PlayerStatusSystem',
      'ReleaseSystem',
      'PlayerMovementSystem',
      'PlayerWeaponSystem',
      'StalkSystem',
      'UnitTimersSystem',
      'SoldierAISystem',
      'UnitActionSystem',
      'ProjectileSystem',
      'GrazeSystem',
      'EffectSystem',
      'ImpactSystem',
      'BattleClockSystem',
      'ReinforcementSystem',
      'AlertSystem',
      'PraiseSystem',
      'VictorySystem',
      'CleanupSystem',
      'FollowCameraSystem',
    ]);
  });

  it('runs the tutorial with TutorialSystem in place of reinforcements, alerts and the victory check', () => {
    expect(names(tutorialPipeline(NO_INPUT))).toEqual([
      'GridSystem',
      'SeparationSystem',
      'CentroidSystem',
      'AuraSystem',
      'HealSystem',
      'ShieldSystem',
      'PlayerStatusSystem',
      'ReleaseSystem',
      'PlayerMovementSystem',
      'PlayerWeaponSystem',
      'StalkSystem',
      'UnitTimersSystem',
      'SoldierAISystem',
      'UnitActionSystem',
      'ProjectileSystem',
      'GrazeSystem',
      'EffectSystem',
      'ImpactSystem',
      'BattleClockSystem',
      'PraiseSystem',
      'TutorialSystem',
      'CleanupSystem',
      'FollowCameraSystem',
    ]);
  });

  it('runs the hangar skirmish without the ace systems', () => {
    expect(names(demoPipeline())).toEqual([
      'GridSystem',
      'SeparationSystem',
      'CentroidSystem',
      'AuraSystem',
      'HealSystem',
      'ShieldSystem',
      'UnitTimersSystem',
      'SoldierAISystem',
      'UnitActionSystem',
      'ProjectileSystem',
      'EffectSystem',
      'DemoDirectorSystem',
      'CleanupSystem',
      'DemoCameraSystem',
    ]);
  });

  it('builds fresh systems for every battle', () => {
    const a = battlePipeline(NO_INPUT).systems;
    const b = battlePipeline(NO_INPUT).systems;
    expect(a.some((s, i) => s === b[i])).toBe(false);
  });
});

import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

/** AGENTS.md rules 3, 4 and 6: src/sim is headless, draws randomness from world.random, and holds no colors. */
const RULES: readonly { readonly name: string; readonly pattern: RegExp }[] = [
  { name: 'browser global', pattern: /(?<![.\w$])(window|document|navigator|localStorage|sessionStorage|requestAnimationFrame|HTMLElement|HTMLCanvasElement|CanvasRenderingContext2D)\b(?!\s*:)/ },
  { name: 'Math.random', pattern: /\bMath\.random\b/ },
  { name: 'color literal', pattern: /(['"`])#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})\b|\b(?:rgba?|hsla?)\(/i },
];

/** Folders of src/ the sim must not import from (they need a browser). */
const BROWSER_LAYERS = new Set(['render', 'ui', 'app', 'audio', 'input', 'main.ts']);

const SRC = fileURLToPath(new URL('../src', import.meta.url));
const SIM = join(SRC, 'sim');

/** Source without comments, so prose like "the dodge window" doesn't count. */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/** Problems in the source of the file at `path` (a path inside src/sim). */
function violations(source: string, path = join(SIM, 'probe.ts')): string[] {
  const code = stripComments(source);
  const found: string[] = [];
  code.split('\n').forEach((line, i) => {
    for (const rule of RULES) if (rule.pattern.test(line)) found.push(`${rule.name} (line ${i + 1}): ${line.trim()}`);
    for (const m of line.matchAll(/\b(?:from|import)\s*\(?\s*['"](\.[^'"]*)['"]/g)) {
      const top = relative(SRC, resolve(dirname(path), m[1]!)).split(sep)[0]!;
      if (BROWSER_LAYERS.has(top) || BROWSER_LAYERS.has(`${top}.ts`)) found.push(`import from src/${top} (line ${i + 1}): ${line.trim()}`);
    }
  });
  return found;
}

const files = (readdirSync(SIM, { recursive: true }) as string[]).filter((f) => f.endsWith('.ts'));

describe('src/sim boundary', () => {
  it('finds the source files', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  it('uses no DOM, Math.random, color literals or browser-layer imports', () => {
    const found: Record<string, string[]> = {};
    for (const file of files) {
      const path = join(SIM, file);
      const v = violations(readFileSync(path, 'utf8'), path);
      if (v.length) found[file] = v;
    }
    expect(found).toEqual({});
  });

  it('the scan catches each kind of violation and ignores comments, property names and sim-local imports', () => {
    expect(violations("const w = window.innerWidth;\nconst r = Math.random();\nconst c = '#ff8800';\nimport { t } from '../ui/HudView';")).toHaveLength(4);
    expect(violations("import { x } from '../../render/palette';", join(SIM, 'systems', 'X.ts'))).toHaveLength(1);
    expect(violations("const c = 'rgba(0,0,0,0.5)';")).toHaveLength(1);
    expect(violations("import type { MoveInput } from '../input';", join(SIM, 'systems', 'X.ts'))).toEqual([]);
    expect(violations('// the dodge window\n/* document */\nconst w = s.window;\nconst o = { window: 1 };\nconst id = 3; // #fff')).toEqual([]);
  });
});

/** Folders outside the sim that read the World between steps. */
const READERS = ['app', 'ui', 'render', 'audio', 'input', 'game'];

describe('world.grid outside the sim', () => {
  // CleanupSystem drops dead units after GridSystem rebuilt the grid, so between steps the grid can
  // point past the end of world.units. Code outside a step reads world.units instead.
  it('is never queried by the app, views, renderer, audio, input or game code', () => {
    const found: string[] = [];
    for (const dir of READERS) {
      const root = join(SRC, dir);
      for (const file of readdirSync(root, { recursive: true }) as string[]) {
        if (!file.endsWith('.ts')) continue;
        const code = stripComments(readFileSync(join(root, file), 'utf8'));
        if (/\.grid\.\w+\(/.test(code)) found.push(`${dir}/${file}`);
      }
    }
    expect(found).toEqual([]);
  });
});

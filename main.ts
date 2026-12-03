// DAWNBID HARBOR — entry program for the make.fun "Make the best tycoon game" bounty.
//
// The playable game lives in game/ as plain static files (game/index.html plus its
// modules, no build step, no network). This program is the hand-in: it stages a
// clean copy of game/ and screenshots/ into the output directory and asks the
// vendored make.fun library to build dossier.json, the summary the judge reads.
//
// Run it the way the grader does (Node 22+):
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// Serve the game locally for a human with:  node serve.ts

import { cpSync, existsSync, lstatSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const root = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps, mirrored from the kit so a local run refuses exactly what
// the grader would refuse: dossier text, screenshot count and size, and the
// game tree's file count, total bytes and longest path.
const caps: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

mkdirSync(outDir, { recursive: true });
cpSync(join(root, 'game'), join(outDir, 'game'), { recursive: true });
if (existsSync(join(root, 'screenshots'))) {
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  cpSync(join(root, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

/** One line per cap violation in the staged tree, so a failed run says everything at once. */
function audit(dir: string): string[] {
  const problems: string[] = [];
  const fmt = (v: number): string => v.toLocaleString('en-US');

  const gameDir = join(dir, 'game');
  if (!existsSync(gameDir)) {
    problems.push('game/ is missing: the static game files belong there, index.html at its root');
  } else {
    let entries = 0;
    let bytes = 0;
    const pending = [''];
    while (pending.length > 0) {
      const rel = pending.pop()!;
      const abs = rel === '' ? gameDir : join(gameDir, rel);
      for (const item of readdirSync(abs, { withFileTypes: true })) {
        const path = rel === '' ? item.name : `${rel}/${item.name}`;
        entries += 1;
        if (Buffer.byteLength(path) > (caps.game_path_max_bytes ?? 1000)) {
          problems.push(`game/${path}: path of ${fmt(Buffer.byteLength(path))} bytes (max ${fmt(caps.game_path_max_bytes ?? 1000)})`);
        }
        if (item.isDirectory()) pending.push(path);
        else if (item.isFile()) bytes += lstatSync(join(gameDir, path)).size;
        else problems.push(`game/${path}: not a plain file or directory`);
      }
    }
    if (entries > (caps.game_max_files ?? 993)) problems.push(`game/ holds ${fmt(entries)} entries (max ${fmt(caps.game_max_files ?? 993)})`);
    if (bytes > (caps.game_max_bytes ?? 50_331_648)) problems.push(`game/ totals ${fmt(bytes)} bytes (max ${fmt(caps.game_max_bytes ?? 50_331_648)})`);
    if (!existsSync(join(gameDir, 'index.html'))) problems.push('game/index.html is missing');
  }

  const shotsDir = join(dir, 'screenshots');
  if (!existsSync(shotsDir)) {
    problems.push('screenshots/ is missing: 3 or 4 PNG or JPEG renders of the game belong there');
  } else {
    const names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (names.length === 0) problems.push('screenshots/ is empty (the first image by name is the cover)');
    if (names.length > (caps.screenshots?.max ?? 4)) problems.push(`screenshots/ holds ${names.length} files (max ${caps.screenshots?.max ?? 4})`);
    for (const name of names) {
      const size = lstatSync(join(shotsDir, name)).size;
      if (size > (caps.screenshots?.max_bytes ?? 262_144)) {
        problems.push(`screenshots/${name} is ${fmt(size)} bytes (max ${fmt(caps.screenshots?.max_bytes ?? 262_144)})`);
      }
    }
  }
  return problems;
}

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  const problems = audit(outDir);
  console.error(`main.ts: dossier refused (${err.message})`);
  for (const line of problems) console.error(`  - ${line}`);
  if (problems.length === 0) console.error('  - no local cap violation found; the refusal is the library\u2019s own');
  process.exitCode = 1;
}

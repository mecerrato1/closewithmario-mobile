// Copies the website's Scenario Builder math into src/lib/websiteMortgage so the
// app's calculator gives the same numbers. Never edit the copy by hand: change
// the website, then run
//
//   node scripts/sync-website-mortgage.mjs ../marios-personal origin/main
//
// Before a website branch is merged, pass WORKTREE as the ref to read the files of
// a checkout as they are on disk (for trying a change out, not for a release):
//
//   node scripts/sync-website-mortgage.mjs <path to the website checkout> WORKTREE
//
// To bring over only some files without replacing the rest of the copy (when
// src/lib/websiteMortgage has work in progress), name them after the ref:
//
//   node scripts/sync-website-mortgage.mjs ../marios-personal origin/main src/lib/mortgage/floridaHousingRates.ts
//
// The named files are copied, with any file they import that the copy does not
// have yet. Files already in the copy are left as they are, and SOURCE.md gets a
// line saying what was copied from where. Add the files to ENTRIES as well, so
// the next full sync keeps them.
//
// The only edit made is dropping ".js" from relative imports, which Metro
// cannot resolve to ".ts" files.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const [repo = '../marios-personal', ref = 'origin/main', ...only] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const OUT = 'src/lib/websiteMortgage';
const worktree = ref === 'WORKTREE';
const CATALOG = 'public/down-payment-assistance.data.json';
const ENTRIES = [
  'src/lib/mortgage/computeScenario.ts',
  'src/lib/mortgage/scenarioRecord.ts',
  'src/lib/mortgage/quickScenarioValues.ts',
  // Florida Housing published rates on a saved scenario, and DPA program names as the website shows them.
  'src/lib/mortgage/floridaHousingRates.ts',
  'src/lib/dpaProgramLabel.ts',
  'src/lib/mortgage/refinanceRecord.ts',
  'src/lib/mortgage/secondLienRecord.ts',
  'src/lib/mortgage/secondLienScenario.ts',
  'src/lib/mortgage/scenarioKind.ts',
  'src/lib/closing-costs/refinanceQuote.ts',
  'src/data/broward-hpa.json',
  // Income Limits tool: county matching, program grouping and the HUD tier math.
  'src/dpa/finder/incomeToolPrograms.ts',
  'src/dpa/finder/incomeLimit.ts',
  'src/dpa/finder/catalog.ts',
  'src/lib/hudIncomeLimits.ts',
  'src/data/floridaCountyGeographies.ts',
  'src/dpa/programCaps.ts',
];
const TEST_DATA = [
  'src/lib/mortgage/scenarioGoldenCases.fixture.ts',
  'src/lib/mortgage/__fixtures__/scenario-golden.json',
  'src/lib/mortgage/scenarioRecordGoldenCases.fixture.ts',
  'src/lib/mortgage/__fixtures__/scenario-record-golden.json',
  'src/lib/mortgage/refinanceSecondLienGoldenCases.fixture.ts',
  'src/lib/mortgage/__fixtures__/refinance-second-lien-record-golden.json',
  // The published DPA catalog, for the Income Limits tests. The app itself fetches the live file.
  CATALOG,
];
const exists = (path) => (worktree ? existsSync(join(repo, path)) : tracked.has(path));
const read = (path) => (worktree ? readFileSync(join(repo, path), 'utf8') : git('show', `${ref}:${path}`));

const tracked = worktree ? new Set() : new Set(git('ls-tree', '-r', '--name-only', ref, 'src', CATALOG).split('\n'));
const files = new Map();

function add(path) {
  if (files.has(path)) return;
  const source = read(path);
  files.set(path, source);
  for (const [, spec] of source.matchAll(/(?:from|import)\s+['"](\.[^'"]+)['"]/g)) {
    const base = posix.join(posix.dirname(path), spec).replace(/\.js$/, '');
    const target = [`${base}.ts`, `${base}/index.ts`, base].find((candidate) => exists(candidate));
    if (!target) throw new Error(`Cannot resolve ${spec} from ${path}`);
    add(target);
  }
}

const outPath = (path) => join(OUT, path.replace(/^src\//, ''));
const copyOf = (source) => source.replace(/((?:from|import)\s+['"]\.[^'"]*?)\.js(['"])/g, '$1$2');
const version = worktree
  ? `an UNMERGED website checkout (branch ${git('rev-parse', '--abbrev-ref', 'HEAD').trim()}, based on commit ${git('rev-parse', 'HEAD').trim()})`
  : `commit ${git('rev-parse', ref).trim()} (${git('log', '-1', '--format=%cs', ref).trim()})`;

if (only.length > 0) {
  for (const entry of only) add(entry);
  const copied = [];
  for (const [path, source] of files) {
    const out = outPath(path);
    if (!only.includes(path) && existsSync(out)) {
      if (readFileSync(out, 'utf8') !== copyOf(source)) console.warn(`Left as it is, though the website's differs: ${out}`);
      continue;
    }
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, copyOf(source));
    copied.push(path.replace(/^src\//, ''));
  }
  const sourceNote = join(OUT, 'SOURCE.md');
  writeFileSync(sourceNote, `${readFileSync(sourceNote, 'utf8').trimEnd()}\n\nAlso copied on their own from ${version}:\n${copied.map((path) => `- ${path}`).join('\n')}\n`);
  console.log(`Copied ${copied.length} files into ${OUT}: ${copied.join(', ')}`);
  process.exit(0);
}

for (const entry of [...ENTRIES, ...TEST_DATA]) add(entry);

rmSync(OUT, { recursive: true, force: true });
for (const [path, source] of files) {
  const out = outPath(path);
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, copyOf(source));
}
writeFileSync(join(OUT, 'SOURCE.md'), [
  '# Website mortgage math (copied, do not edit)',
  '',
  ...(worktree
    ? [
        `Copied from ${version} by scripts/sync-website-mortgage.mjs.`,
        'Sync again from origin/main once that branch is merged, and before any build.',
      ]
    : [`Copied from the website repository at ${version} by scripts/sync-website-mortgage.mjs.`]),
  '',
].join('\n'));
console.log(`Copied ${files.size} files into ${OUT}`);

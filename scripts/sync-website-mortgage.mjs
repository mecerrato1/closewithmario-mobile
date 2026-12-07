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
// The only edit made is dropping ".js" from relative imports, which Metro
// cannot resolve to ".ts" files.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';

const [repo = '../marios-personal', ref = 'origin/main'] = process.argv.slice(2);
const git = (...args) => execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const OUT = 'src/lib/websiteMortgage';
const worktree = ref === 'WORKTREE';
const ENTRIES = [
  'src/lib/mortgage/computeScenario.ts',
  'src/lib/mortgage/scenarioRecord.ts',
  'src/lib/mortgage/quickScenarioValues.ts',
  'src/lib/mortgage/refinanceRecord.ts',
  'src/lib/mortgage/secondLienRecord.ts',
  'src/lib/mortgage/secondLienScenario.ts',
  'src/lib/mortgage/scenarioKind.ts',
  'src/lib/closing-costs/refinanceQuote.ts',
  'src/data/broward-hpa.json',
];
const TEST_DATA = [
  'src/lib/mortgage/scenarioGoldenCases.fixture.ts',
  'src/lib/mortgage/__fixtures__/scenario-golden.json',
  'src/lib/mortgage/scenarioRecordGoldenCases.fixture.ts',
  'src/lib/mortgage/__fixtures__/scenario-record-golden.json',
  'src/lib/mortgage/refinanceSecondLienGoldenCases.fixture.ts',
  'src/lib/mortgage/__fixtures__/refinance-second-lien-record-golden.json',
];
const exists = (path) => (worktree ? existsSync(join(repo, path)) : tracked.has(path));
const read = (path) => (worktree ? readFileSync(join(repo, path), 'utf8') : git('show', `${ref}:${path}`));

const tracked = worktree ? new Set() : new Set(git('ls-tree', '-r', '--name-only', ref, 'src').split('\n'));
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

for (const entry of [...ENTRIES, ...TEST_DATA]) add(entry);

rmSync(OUT, { recursive: true, force: true });
for (const [path, source] of files) {
  const out = join(OUT, path.replace(/^src\//, ''));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, source.replace(/((?:from|import)\s+['"]\.[^'"]*?)\.js(['"])/g, '$1$2'));
}
writeFileSync(join(OUT, 'SOURCE.md'), [
  '# Website mortgage math (copied, do not edit)',
  '',
  ...(worktree
    ? [
        `Copied from an UNMERGED website checkout (branch ${git('rev-parse', '--abbrev-ref', 'HEAD').trim()},`,
        `based on commit ${git('rev-parse', 'HEAD').trim()}) by scripts/sync-website-mortgage.mjs.`,
        'Sync again from origin/main once that branch is merged, and before any build.',
      ]
    : [
        `Copied from the website repository at commit ${git('rev-parse', ref).trim()}`,
        `(${git('log', '-1', '--format=%cs', ref).trim()}) by scripts/sync-website-mortgage.mjs.`,
      ]),
  '',
].join('\n'));
console.log(`Copied ${files.size} files into ${OUT}`);

// Differential test + benchmark for solve.js vs the makefun-diff 1.0.0 vendor oracle.
// Usage:
//   node difftest.mjs [cases.json ...]        compare + benchmark on given case files
//   node difftest.mjs --edge                  run the built-in handcrafted edge cases
//   node difftest.mjs --bench-only <file>     benchmark only (no correctness compare)
// Compares byte-for-byte; exits 1 on any mismatch.
import { readFileSync } from 'node:fs';

const KIT = '/home/hatch/workspace/makefun/kit-diff-speed/diff-speed-01-run-20261126-kit';
const { run: refRun } = await import(KIT + '/baselines/makefun-diff/vendor/makefun-diff/index.js').then(
  (m) => ({ run: (input) => m.diffPatch(input) }),
);
const { run: myRun } = await import('../solve.js');

function firstDiff(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return i;
  return n;
}

export function checkOne(input, label) {
  let ref, mine;
  try {
    ref = refRun(input);
  } catch (e) {
    return { label, ok: false, why: 'reference threw: ' + e.message };
  }
  try {
    mine = myRun(input);
  } catch (e) {
    return { label, ok: false, why: 'mine threw: ' + e.message };
  }
  if (mine === ref) return { label, ok: true, refLen: ref.length };
  const at = firstDiff(mine, ref);
  return {
    label,
    ok: false,
    why: `mismatch at char ${at} (mine len ${mine.length}, ref len ${ref.length})`,
    mineCtx: JSON.stringify(mine.slice(Math.max(0, at - 80), at + 120)),
    refCtx: JSON.stringify(ref.slice(Math.max(0, at - 80), at + 120)),
  };
}

export const EDGE_CASES = [
  ['identical', { old: 'a\nb\nc\n', new: 'a\nb\nc\n' }],
  ['identical-no-trailing-nl', { old: 'a\nb\nc', new: 'a\nb\nc' }],
  ['both-empty', { old: '', new: '' }],
  ['empty-vs-newline', { old: '', new: '\n' }],
  ['newline-vs-empty', { old: '\n', new: '' }],
  ['empty-vs-text', { old: '', new: 'hello\nworld\n' }],
  ['text-vs-empty', { old: 'hello\nworld\n', new: '' }],
  ['single-line-same', { old: 'x', new: 'x' }],
  ['single-line-diff', { old: 'x', new: 'y' }],
  ['single-line-nl-diff', { old: 'x\n', new: 'x' }],
  ['no-trailing-nl-both-sides-diff', { old: 'a\nb', new: 'a\nc' }],
  ['cr-mid-line', { old: 'a\rb\nc\n', new: 'a\rb\nd\n' }],
  ['cr-only-lines', { old: '\r\n\r\nx\n', new: '\r\n\r\ny\n' }],
  ['cr-vs-no-cr', { old: 'a\r\n', new: 'a\n' }],
  ['change-first-line', { old: 'A\nb\nc\n', new: 'Z\nb\nc\n' }],
  ['change-last-line', { old: 'a\nb\nC\n', new: 'a\nb\nZ\n' }],
  ['change-last-line-no-nl', { old: 'a\nb\nC', new: 'a\nb\nZ' }],
  ['all-changed', { old: 'a\nb\nc\n', new: 'x\ny\nz\n' }],
  ['all-changed-no-nl', { old: 'a\nb\nc', new: 'x\ny\nz' }],
  ['insert-only', { old: 'a\nd\n', new: 'a\nb\nc\nd\n' }],
  ['delete-only', { old: 'a\nb\nc\nd\n', new: 'a\nd\n' }],
  ['replace-run-del-before-ins', { old: 'k1\nd1\nd2\nk2\n', new: 'k1\ni1\ni2\nk2\n' }],
  ['merge-6-kept', { old: 'c\na\n1\n2\n3\n4\n5\n6\nb\nz\n', new: 'c\nA\n1\n2\n3\n4\n5\n6\nB\nz\n' }],
  ['split-7-kept', { old: 'c\na\n1\n2\n3\n4\n5\n6\n7\nb\nz\n', new: 'c\nA\n1\n2\n3\n4\n5\n6\n7\nB\nz\n' }],
  ['repeated-empty-lines', { old: '\n'.repeat(50) + 'x\n', new: '\n'.repeat(50) + 'y\n' }],
  ['repeated-lines-ambig', { old: 'a\na\na\nb\na\na\n', new: 'a\nb\na\na\na\n' }],
  ['repeated-block-move', { old: 'p\nq\nr\np\nq\nr\n', new: 'p\nq\nr\nr\np\nq\n' }],
  ['unicode', { old: 'héllo 🌍\nworld\n', new: 'héllo 🌎\nworld\n' }],
  ['surrogate-split', { old: 'a\uD83D\uDE00b\n', new: 'a\uD83D\uDE01b\n' }],
  ['lone-surrogate', { old: 'a\uD800b\n', new: 'a\uD801b\n' }],
  ['whitespace-only-lines', { old: '  \n\t\nx\n', new: ' \n\t\nx\n' }],
  ['long-prefix-suffix', { old: 'same\n'.repeat(200) + 'OLD\n' + 'same\n'.repeat(200), new: 'same\n'.repeat(200) + 'NEW\n' + 'same\n'.repeat(200) }],
  ['swap-adjacent-blocks', { old: 'x\nv\ny\n', new: 'y\nv\nx\n' }],
  ['swap-unique-line', { old: 'x\nv\ny\nz\n', new: 'y\nv\nx\nz\n' }],
  ['interleaved-repeats', { old: 'a\nb\na\nb\na\nb\n', new: 'b\na\nb\na\nb\na\n' }],
  ['insert-at-start', { old: 'b\nc\n', new: 'a\nb\nc\n' }],
  ['insert-at-end-no-nl', { old: 'a\nb', new: 'a\nb\nc' }],
  ['delete-at-start', { old: 'a\nb\nc\n', new: 'b\nc\n' }],
  ['many-small-runs', { old: Array.from({ length: 60 }, (_, i) => `line ${i}`).join('\n') + '\n', new: Array.from({ length: 60 }, (_, i) => (i % 5 === 0 ? `CHANGED ${i}` : `line ${i}`)).join('\n') + '\n' }],
];

import { pathToFileURL } from 'node:url';

const isMain = process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
const args = process.argv.slice(2);
let failures = 0;
let total = 0;

async function runFile(path, benchOnly) {
  const cases = JSON.parse(readFileSync(path, 'utf8'));
  for (const c of cases) {
    total++;
    if (benchOnly) continue;
    const r = checkOne(c.input, `${path}:${c.id}`);
    if (!r.ok) {
      failures++;
      console.log('FAIL', r.label, '-', r.why);
      if (r.mineCtx !== undefined) {
        console.log('  mine:', r.mineCtx);
        console.log('  ref :', r.refCtx);
      }
    }
  }
  return cases;
}

const benchFiles = [];
let doEdge = false;
let benchOnly = false;
for (const a of args) {
  if (a === '--edge') doEdge = true;
  else if (a === '--bench-only') benchOnly = true;
  else benchFiles.push(a);
}

if (doEdge) {
  for (const [label, input] of EDGE_CASES) {
    total++;
    const r = checkOne(input, 'edge:' + label);
    if (!r.ok) {
      failures++;
      console.log('FAIL', r.label, '-', r.why);
      if (r.mineCtx !== undefined) {
        console.log('  mine:', r.mineCtx);
        console.log('  ref :', r.refCtx);
      }
    }
  }
  console.log(`edge cases: ${EDGE_CASES.length - failures} passed, ${failures} failed`);
}

const allCases = [];
for (const f of benchFiles) {
  const cases = await runFile(f, benchOnly);
  allCases.push(...cases);
}
if (benchFiles.length) {
  console.log(`files: ${total} cases checked, ${failures} failed`);
}

// Benchmark: median of 5 runs over all loaded cases (or practice set by default).
const benchCases = allCases.length
  ? allCases
  : JSON.parse(readFileSync(KIT + '/practice/input/cases.json', 'utf8'));
function bench(fn, label) {
  const times = [];
  for (let r = 0; r < 5; r++) {
    const t0 = process.hrtime.bigint();
    for (const c of benchCases) fn(c.input);
    const t1 = process.hrtime.bigint();
    times.push(Number(t1 - t0) / 1e6);
  }
  times.sort((a, b) => a - b);
  const med = times[2];
  console.log(`${label}: median ${med.toFixed(1)} ms over ${benchCases.length} cases (runs: ${times.map((t) => t.toFixed(0)).join(', ')})`);
  return med;
}
const tRef = bench(refRun, 'reference (makefun-diff 1.0.0)');
const tMine = bench(myRun, 'mine (solve.js)');
console.log(`speedup vs baseline: ${(tRef / tMine).toFixed(2)}x`);

if (failures > 0) process.exit(1);
console.log('ALL CORRECTNESS CHECKS PASSED');
}

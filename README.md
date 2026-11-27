# makefun-diff-speed-01-run-20261126

[![make.fun](https://make.fun/badge/diff-speed-01-run-20261126.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![Rank](https://make.fun/badge/diff-speed-01-run-20261126/sulan195/makefun-diff-speed-01-run-20261126/rank.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)
[![Reward](https://make.fun/badge/diff-speed-01-run-20261126/sulan195/makefun-diff-speed-01-run-20261126/reward.svg)](https://make.fun/bounty/diff-speed-01-run-20261126)

Drop-in replacement for `makefun-diff` 1.0.0 targeting the "Diff two texts faster" bounty (deadline 29 Nov 2026 13:07 WIB). `run(input)` returns exactly the same patch as `makefun-diff` 1.0.0 for every `{ old, new }` pair, while being faster on the local practice set. The implementation is `solve.js`: a dependency-free ES module.

## How it works

- Inputs are tokenized to integer line IDs; prefix and suffix are trimmed before the diff.
- Myers greedy diff following the spec exactly: full diagonal scan without pruning; on ties, deletions are preferred over insertions.
- Backtracking runs over a flat `Int32Array` holding the V history (no per-`d` array allocations).
- Patch builder emits 3 lines of context and merges hunks separated by ≤ 6 kept lines, matching `makefun-diff` 1.0.0 output.

## Verification

Local measurements on this VM (Node 24), not server results:

- 39 edge cases + 55 byte-identical file cases pass against the vendor `makefun-diff` 1.0.0 oracle.
- Practice scorer kit: 4/4 passed.
- Determinism: two consecutive runs produced byte-identical output.
- Speed vs baseline "house" implementation: ~2.0–2.45× on the practice kit (513.7 ms vs 1257.9 ms over 4 cases) and on 12 freshly generated cases (1648 ms vs 3364 ms).

## Run it

Node 22+ required. The driver uses `--no-incremental-marking` like the baseline.

```sh
MAKEFUN_INPUT_DIR=<dir with cases.json> \
MAKEFUN_OUTPUT_DIR=<output dir> \
node main.ts
```

## Files

- `solve.js` — solver (ES module, no dependencies).
- `main.ts` — driver harness.
- `tests/` — local verification cases and scripts.

## License

MIT © 2026
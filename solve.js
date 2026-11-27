// Faster drop-in for makefun-diff 1.0.0.
//
// run(input) returns exactly the patch makefun-diff 1.0.0 returns for the
// input { old, new }: the same lines, the same Myers edit script (common
// prefix, then common suffix, then the greedy diagonal search that keeps the
// furthest-reaching path per diagonal and takes the deletion when a deletion
// and an insertion reach the same point, with no pruning of edge diagonals),
// and the same patch text (header, hunks, 3 lines of context, runs at most
// 6 kept lines apart sharing a hunk, "%" after a line with no newline).
//
// Speed comes from doing the search on small integer line ids instead of
// strings, and from keeping the search state in flat Int32Array V-history
// instead of one heap object per search step: the reference allocates a
// linked-list path node per step, this allocates none in the hot loop.

const TYPE_ERROR = 'makefun-diff: the input is { old, new }, two strings';

const KEEP = 0;
const DEL = 1;
const INS = 2;

/** Split a text into lines the way makefun-diff does: cut after every "\n"
 *  (a "\r" is part of its line); a last line with no "\n" is a line too;
 *  the empty text has no lines. */
function splitLines(text) {
  const parts = text.split('\n');
  const lines = new Array(parts.length);
  const last = parts.length - 1;
  for (let i = 0; i < last; i++) lines[i] = parts[i] + '\n';
  if (parts[last] === '') return lines.slice(0, last);
  lines[last] = parts[last];
  return lines;
}

/**
 * The edit script of the middle slices A[0..n) into B[0..m), as runs
 * [{ kind, count }] in order, using makefun-diff's exact greedy Myers rule.
 * A and B hold integer line ids, so equality is one integer comparison.
 *
 * The forward pass stores, for every depth d, the furthest old-line count
 * reached on every diagonal k, in one flat Int32Array: depth d's slice
 * starts at index d*d and holds diagonal k at d*d + (k + d); -1 means the
 * diagonal was not reached at that depth. The backtrack then walks the
 * stored depths from the recorded end point, re-deciding each step with
 * exactly the forward pass's validity and tie-break rules, and reads each
 * step's kept run straight out of the stored V values.
 */
function myersRuns(A, n, B, m) {
  // V-history, grown by doubling; (capD + 1)^2 entries cover depths 0..capD.
  // Size the first allocation to the problem at hand: a tiny segment must
  // not pay for a 1024-deep history (thousands of segments would drown in
  // zeroed allocations).
  let capD = n + m < 1024 ? n + m : 1024;
  let hist = new Int32Array((capD + 1) * (capD + 1));
  const at = (d, k) => d * d + (k + d);

  // Depth 0: the opening snake from the first lines.
  let x = 0;
  while (x < n && x < m && A[x] === B[x]) x++;
  hist[at(0, 0)] = x;

  let endD = 0;
  let endK = 0;
  if (x < n || x < m) {
    outer: for (let d = 1; d <= n + m; d++) {
      if (d > capD) {
        const nextCap = Math.min((n + m) | 0, capD * 2);
        const grown = new Int32Array((nextCap + 1) * (nextCap + 1));
        grown.set(hist);
        hist = grown;
        capD = nextCap;
      }
      const prevBase = (d - 1) * (d - 1);
      const base = d * d;
      // The two predecessor cells and this row's cell each advance by 2 per
      // diagonal step, so keep them as running indices (no per-step math).
      let pDel = prevBase - 2; // (d-1, k-1) at the first k
      let pIns = prevBase; // (d-1, k+1) at the first k
      let idx = base; // (d, k)
      for (let k = -d; k <= d; k += 2, pDel += 2, pIns += 2, idx += 2) {
        const fromDel = k > -d ? hist[pDel] : -1;
        const fromIns = k < d ? hist[pIns] : -1;
        // A deletion is a candidate only while an old line is left to delete;
        // an insertion only while a new line is left to insert. The deletion
        // wins when both candidates reach the same old-line count.
        let nx = -1;
        if (fromDel >= 0 && fromDel < n) nx = fromDel + 1;
        if (fromIns >= 0 && fromIns - k <= m && fromIns > nx) nx = fromIns;
        if (nx < 0) {
          hist[idx] = -1;
          continue;
        }
        let y = nx - k;
        while (nx < n && y < m && A[nx] === B[y]) {
          nx++;
          y++;
        }
        hist[idx] = nx;
        if (nx === n && y === m) {
          endD = d;
          endK = k;
          break outer;
        }
      }
    }
  }

  // Backtrack: from the end point, one step per depth, collecting the runs
  // in reverse. Each step contributes its edit plus the kept run the snake
  // after it covered (read from the stored V values, never walked back).
  const rev = [];
  let k = endK;
  x = hist[at(endD, endK)];
  for (let d = endD; d >= 1; d--) {
    const prevBase = (d - 1) * (d - 1);
    const fromDel = k > -d ? hist[prevBase + (k - 1) + (d - 1)] : -1;
    const fromIns = k < d ? hist[prevBase + (k + 1) + (d - 1)] : -1;
    const delOk = fromDel >= 0 && fromDel < n;
    const insOk = fromIns >= 0 && fromIns - k <= m;
    let kind;
    let kept;
    let prevX;
    if (delOk && (!insOk || fromDel + 1 >= fromIns)) {
      kind = DEL;
      kept = x - (fromDel + 1);
      prevX = fromDel;
      k -= 1;
    } else {
      kind = INS;
      kept = x - fromIns;
      prevX = fromIns;
      k += 1;
    }
    if (kept > 0) pushRun(rev, KEEP, kept);
    pushRun(rev, kind, 1);
    x = prevX;
  }
  // The opening snake (depth 0) is the leading kept run of the middle.
  if (x > 0) pushRun(rev, KEEP, x);
  rev.reverse();
  return rev;
}

/** Append a run, merging with the previous one when it is of the same kind. */
function pushRun(runs, kind, count) {
  const last = runs[runs.length - 1];
  if (last !== undefined && last.kind === kind) last.count += count;
  else runs.push({ kind, count });
}

/** make.fun's own patch of input.old into input.new. */
export function run(input) {
  if (input === null || typeof input !== 'object' || typeof input.old !== 'string' || typeof input.new !== 'string') {
    throw new TypeError(TYPE_ERROR);
  }
  const oldLines = splitLines(input.old);
  const newLines = splitLines(input.new);
  const n = oldLines.length;
  const m = newLines.length;

  // One integer id per distinct line (fresh map per call: no state is kept
  // from one case to the next).
  const ids = new Map();
  const oldIds = new Int32Array(n);
  const newIds = new Int32Array(m);
  for (let i = 0; i < n; i++) {
    const line = oldLines[i];
    let id = ids.get(line);
    if (id === undefined) {
      id = ids.size;
      ids.set(line, id);
    }
    oldIds[i] = id;
  }
  for (let j = 0; j < m; j++) {
    const line = newLines[j];
    let id = ids.get(line);
    if (id === undefined) {
      id = ids.size;
      ids.set(line, id);
    }
    newIds[j] = id;
  }

  // The common prefix, then the common suffix of what is left.
  let prefix = 0;
  while (prefix < n && prefix < m && oldIds[prefix] === newIds[prefix]) prefix++;
  let suffix = 0;
  while (suffix < n - prefix && suffix < m - prefix && oldIds[n - 1 - suffix] === newIds[m - 1 - suffix]) suffix++;

  const runs = [];
  if (prefix > 0) runs.push({ kind: KEEP, count: prefix });
  const middleRuns = myersRuns(
    oldIds.subarray(prefix, n - suffix),
    n - prefix - suffix,
    newIds.subarray(prefix, m - suffix),
    m - prefix - suffix,
  );
  // No spread: a very large edit script could exceed the engine's argument
  // count if its runs were passed as one call's arguments.
  for (const r of middleRuns) runs.push(r);
  if (suffix > 0) runs.push({ kind: KEEP, count: suffix });

  // The change runs: each a stretch of deletions and insertions between two
  // kept lines, at old line o and new line p.
  const changes = [];
  let o = 0;
  let p = 0;
  let deleted = 0;
  let inserted = 0;
  for (const r of runs) {
    if (r.kind === KEEP) {
      o += r.count;
      p += r.count;
      continue;
    }
    let c = changes[changes.length - 1];
    if (c === undefined || c.o + c.dels !== o || c.p + c.ins !== p) {
      c = { o, p, dels: 0, ins: 0 };
      changes.push(c);
    }
    if (r.kind === DEL) {
      c.dels += r.count;
      o += r.count;
      deleted += r.count;
    } else {
      c.ins += r.count;
      p += r.count;
      inserted += r.count;
    }
  }

  // The hunks: change runs at most 2 * 3 kept lines apart share one.
  const hunks = [];
  for (const c of changes) {
    const h = hunks[hunks.length - 1];
    const prev = h !== undefined ? h[h.length - 1] : undefined;
    if (prev !== undefined && c.o - (prev.o + prev.dels) <= 6) h.push(c);
    else hunks.push([c]);
  }

  const out = [`makefun-diff/1 old=${n} new=${m} hunks=${hunks.length} deleted=${deleted} inserted=${inserted}\n`];
  for (const h of hunks) {
    const first = h[0];
    const last = h[h.length - 1];
    const oldStart = Math.max(0, first.o - 3);
    const newStart = first.p - (first.o - oldStart);
    const after = Math.min(3, n - (last.o + last.dels));
    const oldEnd = last.o + last.dels + after;
    const newEnd = last.p + last.ins + after;
    out.push(`@ ${oldStart + 1} ${oldEnd - oldStart} ${newStart + 1} ${newEnd - newStart}\n`);
    let at = oldStart;
    for (const c of h) {
      for (; at < c.o; at++) out.push(written(KEEP, oldLines[at]));
      for (let i = 0; i < c.dels; i++) out.push(written(DEL, oldLines[c.o + i]));
      for (let i = 0; i < c.ins; i++) out.push(written(INS, newLines[c.p + i]));
      at = c.o + c.dels;
    }
    for (; at < oldEnd; at++) out.push(written(KEEP, oldLines[at]));
  }
  return out.join('');
}

/** A line as the patch writes it: its op, the line, a newline, and "%" on a line of its own when it had none. */
function written(kind, line) {
  const op = kind === KEEP ? '=' : kind === DEL ? '-' : '+';
  return line.endsWith('\n') ? `${op}${line}` : `${op}${line}\n%\n`;
}

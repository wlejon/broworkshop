// lib/journey/bounds.js: what no round can be shorter than. An answer that was searched
// for, and not proven, is told beside one of these.

const NONE = 1e9;  // seconds in place of no way
const real = (c) => (c < NONE ? c : NONE);

/** The cheapest way to give each row a column of its own (the Hungarian method). */
export function assignment(n, cost) {
    const u = new Float64Array(n + 1), v = new Float64Array(n + 1), row = new Int32Array(n + 1), way = new Int32Array(n + 1);
    for (let i = 1; i <= n; i++) {
        row[0] = i;
        let j0 = 0;
        const least = new Float64Array(n + 1).fill(Infinity), used = new Uint8Array(n + 1);
        do {
            used[j0] = 1;
            const i0 = row[j0];
            let delta = Infinity, j1 = 0;
            for (let j = 1; j <= n; j++) {
                if (used[j]) continue;
                const c = cost(i0 - 1, j - 1) - u[i0] - v[j];
                if (c < least[j]) {
                    least[j] = c;
                    way[j] = j0;
                }
                if (least[j] < delta) {
                    delta = least[j];
                    j1 = j;
                }
            }
            for (let j = 0; j <= n; j++) {
                if (used[j]) {
                    u[row[j]] += delta;
                    v[j] -= delta;
                } else least[j] -= delta;
            }
            j0 = j1;
        } while (row[j0] !== 0);
        do {
            row[j0] = row[way[j0]];
            j0 = way[j0];
        } while (j0);
    }
    let sum = 0;
    for (let j = 1; j <= n; j++) sum += cost(row[j] - 1, j - 1);
    return sum;
}

// The lightest tree over nodes `first` to n - 1; adds to `degree`.
function tree(n, first, w, degree) {
    const near = new Float64Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    let at = first, sum = 0;
    done[at] = 1;
    for (let count = first + 1; count < n; count++) {
        let next = -1;
        for (let j = first; j < n; j++) {
            if (done[j]) continue;
            const c = w(at, j);
            if (c < near[j]) {
                near[j] = c;
                from[j] = at;
            }
            if (next < 0 || near[j] < near[next]) next = j;
        }
        sum += near[next];
        degree[next]++;
        degree[from[next]]++;
        done[next] = 1;
        at = next;
    }
    return sum;
}

/**
 * Travel that no order of the stops can do with less than: the better of an assignment
 * and of trees with prices on the nodes (Held and Karp's, by subgradients). `end` is
 * 'first', 'last' or 'any'; `best` is the travel of an answer, which sets the steps.
 */
export function tourBound(n, cost, end, best) {
    if (n < 2) return 0;
    const c = (i, j) => real(cost[i * n + j]);
    if (n === 2) return end === 'first' ? c(0, 1) + c(1, 0) : c(0, 1);
    // A way is a round whose last leg, home, costs nothing.
    const last = n - 1;
    const round = (i, j) => {
        if (i === j) return NONE;
        if (end === 'any' && j === 0) return 0;
        if (end === 'last') {
            if (i === last) return j === 0 ? 0 : NONE;
            if (j === 0) return NONE;
        }
        return c(i, j);
    };
    let most = assignment(n, round);
    // Whichever way each road is driven.
    const s = new Float64Array(n * n);
    for (let i = 0; i < n; i++) {
        for (let j = 0; j < i; j++) {
            let v = Math.min(c(i, j), c(j, i));
            if (end !== 'first' && j === 0) v = c(0, i);
            if (end === 'last' && i === last) v = j === 0 ? NONE : c(j, last);
            s[i * n + j] = s[j * n + i] = v;
        }
    }
    const price = new Float64Array(n), w = (i, j) => s[i * n + j] + price[i] + price[j];
    let pace = 1.6, stale = 0;
    for (let t = 0; t < 150 && pace > 0.01; t++) {
        const degree = new Int32Array(n), want = new Int32Array(n).fill(2);
        let sum = 0;
        for (let i = 0; i < n; i++) sum -= 2 * price[i];
        if (end === 'first') {
            sum += tree(n, 1, w, degree);
            let a = -1, b = -1;
            for (let j = 1; j < n; j++) {
                if (a < 0 || w(0, j) < w(0, a)) {
                    b = a;
                    a = j;
                } else if (b < 0 || w(0, j) < w(0, b)) b = j;
            }
            sum += w(0, a) + w(0, b);
            degree[a]++;
            degree[b]++;
            degree[0] = 2;
        } else {
            sum += tree(n, 0, w, degree);
            let e = last;
            if (end === 'any') for (let i = 1; i < n; i++) if (price[i] < price[e]) e = i;
            sum += price[0] + price[e];
            want[0] = want[e] = 1;
        }
        if (sum > most + 1e-9) {
            most = sum;
            stale = 0;
        } else if (++stale >= 8) {
            pace /= 2;
            stale = 0;
        }
        let off = 0;
        for (let i = 0; i < n; i++) off += (degree[i] - want[i]) ** 2;
        if (!off || !(best > sum)) break;
        for (let i = 0; i < n; i++) price[i] += pace * (best - sum) / off * (degree[i] - want[i]);
    }
    return most;
}

/**
 * Travel that no rounds from node 0 can do with less than, whatever the vehicles:
 * each job is seen once, all hang together over the depot, and `fewest` rounds leave it.
 * With `load` (each node's part of the largest vehicle) also that no vehicle comes to
 * more jobs than it can carry; that part needs times where no detour is quicker.
 */
export function roundsBound(n, cost, fewest, load, best) {
    if (n < 2) return 0;
    const c = (i, j) => real(cost[i * n + j]), price = new Float64Array(n), w = (i, j) => Math.min(c(i, j), c(j, i)) + price[i] + price[j];
    let most = 0;
    if (load) for (let i = 1; i < n; i++) most += load[i] * (c(0, i) + c(i, 0));
    let pace = 1.6, stale = 0;
    for (let t = 0; t < 150 && pace > 0.01; t++) {
        const degree = new Int32Array(n);
        let sum = tree(n, 0, w, degree), least = Infinity;
        for (let i = 1; i < n; i++) {
            sum -= 2 * price[i];
            least = Math.min(least, w(0, i));
        }
        sum += least * fewest;  // the tree is every round without one of its legs at the depot
        if (sum > most + 1e-9) {
            most = sum;
            stale = 0;
        } else if (++stale >= 8) {
            pace /= 2;
            stale = 0;
        }
        let off = 0;
        for (let i = 1; i < n; i++) off += (degree[i] - 2) ** 2;
        if (!off || !(best > sum)) break;
        // Prices stay at 0 or more, so that no leg left out of the tree is below nothing.
        for (let i = 1; i < n; i++) price[i] = Math.max(0, price[i] + pace * (best - sum) / off * (degree[i] - 2));
    }
    return most;
}

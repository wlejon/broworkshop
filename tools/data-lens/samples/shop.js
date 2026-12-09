// samples/shop.js — a year of a small chain's daily sales, generated from a
// seed so its stories are known exactly (a companion exploring it should
// find them, and tests can check that it did):
//   - weekends sell ~40% more than weekdays
//   - a promotion on "lamp" from 2025-06-02 to 2025-06-15 triples its units
//   - "kettle" declines steadily, to about a third by December
//   - store "Harbour" is closed 2025-09-08 to 2025-09-21 (no rows)
//   - one row, 2025-11-05 "mug" at "Market", has its price typed 100x
// Output: NDJSON, one row per day x store x product.

export const SHOP_FACTS = {
    promo: { product: 'lamp', from: '2025-06-02', to: '2025-06-15' },
    declining: 'kettle',
    closed: { store: 'Harbour', from: '2025-09-08', to: '2025-09-21' },
    typo: { date: '2025-11-05', product: 'mug', store: 'Market' },
};

function rng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6D2B79F5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

const PRODUCTS = [
    { product: 'mug', category: 'kitchen', price: 9.5, base: 14 },
    { product: 'kettle', category: 'kitchen', price: 34, base: 6 },
    { product: 'lamp', category: 'home', price: 48, base: 3 },
    { product: 'candle', category: 'home', price: 12, base: 9 },
    { product: 'notebook', category: 'paper', price: 6.5, base: 18 },
];
const STORES = [{ store: 'Market', size: 1.3 }, { store: 'Harbour', size: 1.0 }, { store: 'Station', size: 0.7 }];

export function shopNdjson() {
    const r = rng(20251);
    const lines = [];
    const start = Date.UTC(2025, 0, 1);
    for (let d = 0; d < 365; d++) {
        const t = start + d * 86400000;
        const date = new Date(t).toISOString().slice(0, 10);
        const dow = new Date(t).getUTCDay();
        const weekend = dow === 0 || dow === 6 ? 1.4 : 1;
        for (const s of STORES) {
            if (s.store === SHOP_FACTS.closed.store && date >= SHOP_FACTS.closed.from && date <= SHOP_FACTS.closed.to) continue;
            for (const p of PRODUCTS) {
                let mean = p.base * s.size * weekend;
                if (p.product === SHOP_FACTS.declining) mean *= 1 - 0.65 * (d / 364);
                if (p.product === SHOP_FACTS.promo.product && date >= SHOP_FACTS.promo.from && date <= SHOP_FACTS.promo.to) mean *= 3;
                const units = Math.max(0, Math.round(mean + (r() + r() + r() - 1.5) * Math.sqrt(mean) * 1.2));
                let price = p.price;
                if (date === SHOP_FACTS.typo.date && p.product === SHOP_FACTS.typo.product && s.store === SHOP_FACTS.typo.store) price *= 100;
                lines.push(JSON.stringify({ date, store: s.store, product: p.product, category: p.category, units, price, revenue: +(units * price).toFixed(2) }));
            }
        }
    }
    return lines.join('\n');
}

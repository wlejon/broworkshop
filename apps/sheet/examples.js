// apps/sheet/examples.js — three workbooks, made when they are opened: what a
// household spends, the marks of a class, the stock of a small shop. All made up.

const HEAD = { bold: true, fill: '#e8eefa', border: { bottom: 'thin' } }, TITLE = { bold: true, size: 16 }, NOTE = { italic: true, color: '#69707d' }, IN = { color: '#1a5fb4' }, SMALL = { width: 460, height: 290 };
const day = (y, m, d) => new Date(Date.UTC(y, m - 1, d));
/** The same few numbers each time: 0 to 1. */
function dice(seed) { let s = seed; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; }

function budget() {
    const book = bro.sheet.create(), s = book.sheets.length ? book.sheet(0) : book.add('Budget');
    s.name = 'Budget';
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'], lines = [['Rent', 980, 0], ['Food', 420, 60], ['Heating and light', 135, 45], ['Travel', 90, 35], ['Clothes', 60, 50], ['Going out', 110, 60], ['Insurance', 74, 0]], r = dice(11), last = 5 + lines.length;
    s.set('A1', 'A household budget', TITLE).set('A2', 'Change the blue numbers', NOTE);
    s.setRows('A4', [['', ...months, 'Total', 'Planned', 'Left']]); s.style('A4:J4', HEAD); s.style('B4:J4', { align: 'right' });
    s.set('A5', 'Income', { bold: true }); months.forEach((_, i) => s.set([5, i + 2], i === 2 ? 2650 : 2350, IN));
    lines.forEach(([name, base, more], i) => {
        const row = 6 + i;
        s.set([row, 1], name); months.forEach((_, m) => s.set([row, m + 2], Math.round(base + (r() - 0.35) * more), IN));
        s.set([row, 8], `=SUM(B${row}:G${row})`).set([row, 9], base * 6, IN).set([row, 10], `=I${row}-H${row}`);
    });
    const T = last + 1, S = last + 2;
    s.set('H5', '=SUM(B5:G5)').set([T, 1], 'Spent', { bold: true, border: { top: 'thin' } }).set([S, 1], 'Saved', { bold: true });
    for (const c of 'BCDEFGHIJ') { s.set(`${c}${T}`, `=SUM(${c}6:${c}${last})`, { bold: true, border: { top: 'thin' } }); if (c < 'I') s.set(`${c}${S}`, `=${c}5-${c}${T}`, { bold: true }); }
    s.set([S + 1, 1], 'Saved so far'); 'BCDEFG'.split('').forEach((c, i) => s.set(`${c}${S + 1}`, i ? `=${'BCDEFG'[i - 1]}${S + 1}+${c}${S}` : `=B${S}`));
    s.style(`B5:J${S + 1}`, { format: '#,##0' }); s.column('A', 19); s.column('B:J', 9); s.freeze('B5');
    s.highlight(`J6:J${last}`, { when: '<', value: 0, style: { color: '#c62828', bold: true } }).highlight(`H6:H${last}`, { bars: '#a9c8ef' });
    s.chart({ type: 'column', series: lines.map(([name], i) => ({ name, values: `B${6 + i}:G${6 + i}`, categories: 'B4:G4' })), stacked: true, title: 'What each month went on', at: `A${S + 4}`, ...SMALL });
    s.chart({ type: 'line', series: [{ name: 'Saved so far', values: `B${S + 1}:G${S + 1}`, categories: 'B4:G4' }], title: 'Saved so far', at: `H${S + 4}`, ...SMALL });
    return book;
}

function marks() {
    const book = bro.sheet.create(), s = book.sheets.length ? book.sheet(0) : book.add('Marks'), r = dice(29);
    s.name = 'Marks';
    const names = ['Ada Moss', 'Ben Hale', 'Cara Finch', 'Dev Rao', 'Elsa Lind', 'Finn Oakes', 'Gita Sen', 'Hugo Marsh', 'Iris Vale', 'Jon Berg', 'Kaya Stone', 'Leo Brandt', 'Mina Cho', 'Noah Reed', 'Olga Petrov', 'Pia Holm', 'Quinn Ash', 'Rosa Lima'], n = names.length, end = 5 + n;
    // A sheet is there before a formula names it.
    const g = book.add('Grades', [['From', 'Grade', 'How many'], [0, 'F'], [40, 'E'], [50, 'D'], [60, 'C'], [70, 'B'], [85, 'A']]);
    s.set('A1', 'Class 7b, spring term', TITLE).set('A2', 'Marks out of 100', NOTE);
    s.setRows('A5', [['Name', 'Essay', 'Test 1', 'Test 2', 'Project', 'Mark', 'Grade', 'Place']]); s.style('A5:H5', HEAD); s.style('B5:F5', { align: 'right' }); s.style('G5', { align: 'center' }); s.style('H5', { align: 'right' });
    s.set('A4', 'Counts', NOTE); [0.2, 0.25, 0.25, 0.3].forEach((w, i) => s.set([4, i + 2], w, { format: '0%', ...IN })); s.set('F4', '=SUM(B4:E4)', { format: '0%' });
    names.forEach((name, i) => {
        const row = 6 + i, able = 45 + r() * 45;
        s.set([row, 1], name);
        for (let k = 0; k < 4; k++) s.set([row, k + 2], (i === 6 && k === 2) || (i === 13 && k === 3) ? null : Math.max(18, Math.min(100, Math.round(able + (r() - 0.5) * 26))), IN);
        // What was missed does not count, and the rest counts for more.
        s.set([row, 6], `=SUMPRODUCT($B$4:$E$4,B${row}:E${row})/SUMPRODUCT($B$4:$E$4,--ISNUMBER(B${row}:E${row}))`, { format: '0.0', bold: true });
        s.set([row, 7], `=VLOOKUP(F${row},Grades!$A$2:$B$7,2,TRUE)`, { align: 'center' }).set([row, 8], `=RANK(F${row},$F$6:$F$${end})`);
    });
    s.set([end + 2, 1], 'Average', { bold: true }).set([end + 3, 1], 'Median', { bold: true }).set([end + 4, 1], 'Under 50', { bold: true });
    for (const c of 'BCDEF') s.set(`${c}${end + 2}`, `=AVERAGE(${c}6:${c}${end})`, { format: '0.0' }).set(`${c}${end + 3}`, `=MEDIAN(${c}6:${c}${end})`, { format: '0.0' }).set(`${c}${end + 4}`, `=COUNTIF(${c}6:${c}${end},"<50")`);
    s.column('A', 18); s.column('B:H', 9); s.freeze('B6');
    s.highlight(`B6:E${end}`, { scale: ['#f4b6ae', '#fff3c4', '#b7dfb9'] }).highlight(`F6:F${end}`, { when: '<', value: 50, style: { color: '#c62828' } }).highlight(`H6:H${end}`, { formula: '=H6<=3', style: { bold: true, fill: '#ffe08a' } });
    s.validate(`B6:E${end}`, { type: 'decimal', min: 0, max: 100, message: 'A mark is from 0 to 100' });
    g.style('A1:C1', HEAD); for (let i = 2; i <= 7; i++) g.set(`C${i}`, `=COUNTIF(Marks!$G$6:$G$${end},B${i})`);
    g.chart({ type: 'column', series: [{ name: 'Pupils', values: 'C2:C7', categories: 'B2:B7' }], title: 'Grades in the class', at: 'E2', ...SMALL });
    return book;
}

function stock() {
    const book = bro.sheet.create(), s = book.sheets.length ? book.sheet(0) : book.add('Stock'), r = dice(5);
    s.name = 'Stock';
    const goods = [['Tea, black', 'Drinks', 3.1, 5.2], ['Tea, green', 'Drinks', 3.4, 5.6], ['Coffee, 500 g', 'Drinks', 6.2, 9.9], ['Honey', 'Larder', 4.1, 7.5], ['Jam, plum', 'Larder', 2.2, 4.1], ['Olive oil', 'Larder', 6.8, 11.5], ['Rice, 1 kg', 'Larder', 1.6, 2.9], ['Soap', 'Home', 1.1, 2.8], ['Candles', 'Home', 2.6, 5.5], ['Matches', 'Home', 0.4, 1.2], ['Notebook', 'Paper', 1.9, 4.4], ['Pencils, 12', 'Paper', 2.3, 4.9], ['Envelopes', 'Paper', 1.2, 2.6]], end = 4 + goods.length, first = [70, 64, 60, 40, 75, 39, 60, 80, 36, 140, 45, 30, 50];
    const rows = Array.from({ length: 240 }, (_, i) => { const g = Math.floor(r() ** 1.3 * goods.length); return [day(2025, 3, 1 + Math.floor(i / 8)), goods[g][0], 1 + Math.floor(r() * 3)]; });
    const t = book.add('Sales', [['Day', 'Item', 'Pieces', 'Taken', 'Kind'], ...rows]);
    s.set('A1', 'The shop on the corner: stock', TITLE);
    s.setRows('A4', [['Item', 'Kind', 'Cost', 'Price', 'Margin', 'At start', 'Sold', 'Left', 'Order at', 'Worth', 'To do']]); s.style('A4:K4', HEAD); s.style('C4:J4', { align: 'right' });
    goods.forEach(([item, kind, cost, price], i) => {
        const row = 5 + i;
        s.setRows(`A${row}`, [[item, kind, cost, price]]); s.style(`C${row}:D${row}`, { format: '0.00', ...IN });
        s.set(`E${row}`, `=(D${row}-C${row})/D${row}`, { format: '0%' }).set(`F${row}`, first[i], IN).set(`G${row}`, `=SUMIFS(Sales!$C$2:$C$241,Sales!$B$2:$B$241,A${row})`).set(`H${row}`, `=F${row}-G${row}`).set(`I${row}`, Math.max(5, Math.round(first[i] / 4)), IN);
        s.set(`J${row}`, `=H${row}*C${row}`, { format: '#,##0.00' }).set(`K${row}`, `=IF(H${row}<=0,"Sold out",IF(H${row}<=I${row},"Order",""))`);
    });
    s.set(`A${end + 1}`, 'All', { bold: true }); for (const c of 'FGHJ') s.set(`${c}${end + 1}`, `=SUM(${c}5:${c}${end})`, { bold: true, format: '#,##0' });
    s.column('A', 17); s.column('B:K', 10); s.freeze('B5');
    s.highlight(`K5:K${end}`, { when: '=', value: 'Order', style: { fill: '#ffe08a', bold: true } }).highlight(`A5:K${end}`, { formula: '=$K5="Sold out"', style: { fill: '#fbdcd9' } }).highlight(`E5:E${end}`, { bars: '#b7dfb9' });
    s.validate(`B5:B${end}`, { list: ['Drinks', 'Larder', 'Home', 'Paper'], message: 'One of the four kinds' });
    t.style('A1:E1', HEAD);
    for (let i = 2; i <= 241; i++) t.set(`D${i}`, `=C${i}*VLOOKUP(B${i},Stock!$A$5:$D$${end},4,FALSE)`).set(`E${i}`, `=VLOOKUP(B${i},Stock!$A$5:$B$${end},2,FALSE)`);
    t.style('A2:A241', { format: 'yyyy-mm-dd' }); t.style('D2:D241', { format: '0.00' }); t.column('A', 12); t.column('B', 17); t.freeze('A2'); t.validate('B2:B241', { list: `=Stock!$A$5:$A$${end}`, message: 'An item of the stock' });
    const p = book.add('By kind'); p.pivot('A3', { source: 'Sales!A1:E241', rows: 'Kind', values: [{ field: 'Taken', as: 'sum' }, { field: 'Pieces', as: 'sum' }] }); p.set('A1', 'Taken by kind', TITLE); p.column('A', 14); p.column('B:C', 16); p.style('B4:B9', { format: '#,##0.00' });
    s.chart({ type: 'bar', series: [{ name: 'Left', values: `H5:H${end}`, categories: `A5:A${end}` }], title: 'What is left', at: `A${end + 4}`, ...SMALL, height: 340 });
    return book;
}

export const EXAMPLES = [
    { id: 'budget', title: 'Household budget', make: budget },
    { id: 'marks', title: 'Marks of a class', make: marks },
    { id: 'stock', title: 'Stock of a shop', make: stock },
];

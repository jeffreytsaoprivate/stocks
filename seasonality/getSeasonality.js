/**
 * getSeasonality.js
 * ------------------------------------------------------------------------
 * Downloads daily price history for the S&P 500, Dow Jones, Nasdaq-100 and
 * Nasdaq Composite indices plus their major ETFs — plain, leveraged (2x, 3x)
 * and inverse (-1x, -2x, -3x) — using getHistoricalData() from stocks.js,
 * and writes seasonality-data.js for seasonality.html, which runs all the
 * calendar / election-cycle statistics in the browser.
 *
 * ETFs use the split- and dividend-adjusted close (total return, and
 * correct across the frequent reverse splits of inverse/leveraged funds).
 * Indices are price-only (no dividends).
 *
 * Output: seasonality-data.js — defines `const SEASONALITY_DATA = {...}`,
 * written next to this script and uploaded to GitHub
 * (jeffreytsaoprivate/stocks), where seasonality.html loads it from.
 *
 * Usage:
 *   node getSeasonality.js            (30 years, the default)
 *   node getSeasonality.js 15         (any number of years; funds that are
 *                                      younger simply start later)
 *
 * With 30 years the indices go back to the 1990s, but most leveraged and
 * inverse ETFs only launched in 2006-2010 (QQQM in 2020), so their tests
 * use their own shorter histories.
 *
 * To add or remove a fund, edit INSTRUMENTS below — the dashboard reads the
 * list (family, leverage, description) from the data file.
 * ------------------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');
const { getHistoricalData } = require('../lib/stocks.js');
const { uploadToGitHub } = require('../lib/github.js');

// lev = daily leverage vs the family's index (negative = inverse).
const INSTRUMENTS = [
    // --- S&P 500 ---
    { sym: '^GSPC', family: 'sp500',  lev: 1,  type: 'index', name: 'S&P 500 index' },
    { sym: 'SPY',   family: 'sp500',  lev: 1,  type: 'etf',   name: 'SPDR S&P 500 ETF' },
    { sym: 'IVV',   family: 'sp500',  lev: 1,  type: 'etf',   name: 'iShares Core S&P 500' },
    { sym: 'VOO',   family: 'sp500',  lev: 1,  type: 'etf',   name: 'Vanguard S&P 500' },
    { sym: 'SSO',   family: 'sp500',  lev: 2,  type: 'etf',   name: 'ProShares Ultra S&P500' },
    { sym: 'UPRO',  family: 'sp500',  lev: 3,  type: 'etf',   name: 'ProShares UltraPro S&P500' },
    { sym: 'SPXL',  family: 'sp500',  lev: 3,  type: 'etf',   name: 'Direxion Daily S&P 500 Bull 3X' },
    { sym: 'SH',    family: 'sp500',  lev: -1, type: 'etf',   name: 'ProShares Short S&P500' },
    { sym: 'SDS',   family: 'sp500',  lev: -2, type: 'etf',   name: 'ProShares UltraShort S&P500' },
    { sym: 'SPXU',  family: 'sp500',  lev: -3, type: 'etf',   name: 'ProShares UltraPro Short S&P500' },
    { sym: 'SPXS',  family: 'sp500',  lev: -3, type: 'etf',   name: 'Direxion Daily S&P 500 Bear 3X' },
    // --- Dow Jones Industrial Average ---
    { sym: '^DJI',  family: 'dow',    lev: 1,  type: 'index', name: 'Dow Jones Industrial Average' },
    { sym: 'DIA',   family: 'dow',    lev: 1,  type: 'etf',   name: 'SPDR Dow Jones Industrial Average ETF' },
    { sym: 'DDM',   family: 'dow',    lev: 2,  type: 'etf',   name: 'ProShares Ultra Dow30' },
    { sym: 'UDOW',  family: 'dow',    lev: 3,  type: 'etf',   name: 'ProShares UltraPro Dow30' },
    { sym: 'DOG',   family: 'dow',    lev: -1, type: 'etf',   name: 'ProShares Short Dow30' },
    { sym: 'DXD',   family: 'dow',    lev: -2, type: 'etf',   name: 'ProShares UltraShort Dow30' },
    { sym: 'SDOW',  family: 'dow',    lev: -3, type: 'etf',   name: 'ProShares UltraPro Short Dow30' },
    // --- Nasdaq-100 (what QQQ and its leveraged/inverse funds track) ---
    { sym: '^NDX',  family: 'ndx',    lev: 1,  type: 'index', name: 'Nasdaq-100 index' },
    { sym: 'QQQ',   family: 'ndx',    lev: 1,  type: 'etf',   name: 'Invesco QQQ Trust' },
    { sym: 'QQQM',  family: 'ndx',    lev: 1,  type: 'etf',   name: 'Invesco Nasdaq 100 ETF (since 2020)' },
    { sym: 'QLD',   family: 'ndx',    lev: 2,  type: 'etf',   name: 'ProShares Ultra QQQ' },
    { sym: 'TQQQ',  family: 'ndx',    lev: 3,  type: 'etf',   name: 'ProShares UltraPro QQQ' },
    { sym: 'PSQ',   family: 'ndx',    lev: -1, type: 'etf',   name: 'ProShares Short QQQ' },
    { sym: 'QID',   family: 'ndx',    lev: -2, type: 'etf',   name: 'ProShares UltraShort QQQ' },
    { sym: 'SQQQ',  family: 'ndx',    lev: -3, type: 'etf',   name: 'ProShares UltraPro Short QQQ' },
    // --- Nasdaq Composite ---
    { sym: '^IXIC', family: 'ixic',   lev: 1,  type: 'index', name: 'Nasdaq Composite index' },
    { sym: 'ONEQ',  family: 'ixic',   lev: 1,  type: 'etf',   name: 'Fidelity Nasdaq Composite Index ETF' },
];
const FAMILIES = { sp500: 'S&P 500', dow: 'Dow Jones', ndx: 'Nasdaq-100', ixic: 'Nasdaq Composite' };

const YEARS_OF_HISTORY = Number(process.argv[2]) > 0 ? Number(process.argv[2]) : 30;
const BUFFER_MONTHS = 3;       // so the first full year has a prior Oct / Dec close
const INTERVAL = '1d';
const GITHUB_REPO = 'jeffreytsaoprivate/stocks';
const OUTPUT_FILE = 'seasonality-data.js';

function sleep(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }

async function fetchSymbol(symbol, startDate, endDate) {
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const res = await getHistoricalData(symbol, startDate, endDate, INTERVAL);
        if (res.status === 'success') return res.stockData;
        console.log(`  [${symbol}] ${res.status} ${res.statusdetails || ''} (attempt ${attempt}/${maxAttempts}), retrying...`);
        await sleep(1500 * attempt);
    }
    throw new Error(`Failed to fetch ${symbol} after ${maxAttempts} attempts`);
}

async function main() {
    const endDate = new Date();
    const startDate = new Date(endDate.getTime());
    startDate.setFullYear(startDate.getFullYear() - YEARS_OF_HISTORY);
    startDate.setMonth(startDate.getMonth() - BUFFER_MONTHS);

    console.log(`Fetching ${YEARS_OF_HISTORY}y (+${BUFFER_MONTHS} mo buffer) of daily data for ${INSTRUMENTS.length} instruments`);
    console.log(`Range: ${startDate.toISOString().slice(0, 10)} -> ${endDate.toISOString().slice(0, 10)}`);

    const raw = {}, failed = [];
    for (const inst of INSTRUMENTS) {
        process.stdout.write(`Fetching ${inst.sym.padEnd(6)} `);
        try {
            const rows = (await fetchSymbol(inst.sym, startDate, endDate))
                .map(row => ({ date: row.Date.toISOString().slice(0, 10), close: row.AdjClose ?? row.Close }))
                .filter(r => r.close !== null && r.close !== undefined && !Number.isNaN(r.close) && r.close > 0)
                .sort((a, b) => a.date.localeCompare(b.date));
            const dedup = rows.filter((r, i) => i === 0 || r.date !== rows[i - 1].date);
            if (dedup.length < 60) throw new Error(`only ${dedup.length} bars`);
            raw[inst.sym] = dedup;
            console.log(`${String(dedup.length).padStart(5)} bars  ${dedup[0].date} -> ${dedup[dedup.length - 1].date}`);
        } catch (err) {
            failed.push(inst.sym);
            console.log(`FAILED (${err.message}) — skipped`);
        }
        await sleep(600);
    }

    // One shared, sorted date axis; each series stores its start position on
    // that axis plus closes aligned to it (null on the rare missing day).
    const dates = [...new Set(Object.values(raw).flatMap(rows => rows.map(r => r.date)))].sort();
    const pos = new Map(dates.map((d, i) => [d, i]));
    const series = {};
    for (const [sym, rows] of Object.entries(raw)) {
        const s = pos.get(rows[0].date), e = pos.get(rows[rows.length - 1].date);
        const c = new Array(e - s + 1).fill(null);
        // 6 significant digits keeps daily returns exact to ~1e-5 even for
        // low-priced or heavily reverse-split-adjusted funds.
        rows.forEach(r => { c[pos.get(r.date) - s] = Number(r.close.toPrecision(6)); });
        series[sym] = { s, c };
    }

    const output = {
        format: 2,
        generatedAt: new Date().toISOString(),
        yearsOfHistory: YEARS_OF_HISTORY,
        interval: INTERVAL,
        families: FAMILIES,
        instruments: INSTRUMENTS.filter(i => raw[i.sym]),
        failed,
        dates,
        series,
    };
    const fileContent =
        `// Auto-generated by getSeasonality.js on ${output.generatedAt}\n` +
        `// Do not edit by hand - re-run "node getSeasonality.js" to refresh.\n` +
        `const SEASONALITY_DATA = ${JSON.stringify(output)};\n`;

    const outPath = path.join(__dirname, OUTPUT_FILE);
    fs.writeFileSync(outPath, fileContent, 'utf8');
    console.log(`\nWrote ${outPath} (${(fileContent.length / 1024).toFixed(0)} KB, ${Object.keys(series).length} instruments)`);
    if (failed.length) console.log(`Skipped (download failed): ${failed.join(', ')}`);

    process.stdout.write(`Uploading ${OUTPUT_FILE} to GitHub (${GITHUB_REPO})...`);
    const err = await uploadToGitHub(GITHUB_REPO, OUTPUT_FILE, fileContent);
    if (err) {
        console.error(`\nFailed to upload ${OUTPUT_FILE}: ${err}`);
        process.exitCode = 1;
        return;
    }
    console.log(' Done.');
}

main().catch(err => {
    console.error('Failed:', err);
    process.exit(1);
});

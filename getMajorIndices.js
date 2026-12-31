/**
 * getMajorIndices.js
 * ------------------------------------------------------------------------
 * Downloads ~25 years of price history for the major US indices and a few
 * related series:
 *   ^GSPC  S&P 500             ^VIX  Cboe Volatility Index (S&P 500)
 *   ^NDX   Nasdaq-100          QQQ / TQQQ  funds tracking the Nasdaq-100
 *   ^DJI   Dow Jones Industrial Average
 * using the getHistoricalData() function from stocks.js, then computes,
 * for every timepoint, the trailing growth (% return) over the
 * past 1 / 3 / 5 / 10 years.
 *
 * Growth is computed against an INTERPOLATED price at "today - N years"
 * (linearly interpolated between the two nearest actual bars).
 * If "today - N years" falls before the first available data point for
 * that symbol, the growth is left as `null` rather than extrapolated.
 *
 * Output: MajorIndicesData.js — a plain browser-loadable JS file that
 * defines `const STOCK_DATA = { ... }`. It is written next to this script
 * and uploaded to GitHub (jeffreytsaoprivate/stocks). Each page picks only
 * the symbols it needs:
 *   Nasdaq.html     — ^NDX / QQQ / TQQQ prices, growth and correlation
 *   volatility.html — ^GSPC and ^VIX around event dates
 *
 * Usage:
 *   node getMajorIndices.js
 *
 * Requires: axios (same dependency as stocks.js)
 *   npm install axios
 * ------------------------------------------------------------------------
 */

const fs = require('fs');
const path = require('path');
const { getHistoricalData } = require('../lib/stocks.js');
const { uploadToGitHub } = require('../lib/github.js');
const SYMBOLS = ['^GSPC', '^VIX', '^NDX', 'QQQ', 'TQQQ', '^DJI'];
const YEARS_OF_HISTORY = 25;
const GROWTH_DURATIONS = [1, 3, 5, 10]; // years
const INTERVAL = '1d'; // '1wk';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function addYears(date, years) {
    const d = new Date(date.getTime());
    d.setFullYear(d.getFullYear() + years);
    return d;
}

function subYears(date, years) {
    return addYears(date, -years);
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Fetch historical data for a symbol, with a couple of retries
 * since Yahoo's crumb/cookie session occasionally needs a moment to settle.
 */
async function fetchSymbol(symbol, startDate, endDate) {
    const maxAttempts = 4;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
        const res = await getHistoricalData(symbol, startDate, endDate, INTERVAL);
        if (res.status === 'success') {
            return res.stockData;
        }
        if (res.status === 'busy') {
            console.log(`  [${symbol}] session stale (attempt ${attempt}/${maxAttempts}), retrying...`);
            await sleep(1500 * attempt);
            continue;
        }
        // 'not found' / 'format error' / 'I/O error' - surface and retry a couple times too
        console.log(`  [${symbol}] fetch issue: ${res.status} ${res.statusdetails || ''} (attempt ${attempt}/${maxAttempts})`);
        await sleep(1500 * attempt);
    }
    throw new Error(`Failed to fetch ${symbol} after ${maxAttempts} attempts`);
}

/**
 * Binary search for the interpolated price at `targetDate` within an
 * ascending-by-date array of {date: Date, price: number}.
 * Returns null if targetDate is before the first data point (no
 * extrapolation) or the array is empty.
 */
function interpolatePrice(sortedAsc, targetDate) {
    if (sortedAsc.length === 0) return null;

    const targetTime = targetDate.getTime();
    const firstTime = sortedAsc[0].date.getTime();
    const lastTime = sortedAsc[sortedAsc.length - 1].date.getTime();

    if (targetTime < firstTime) return null; // would require extrapolation backward
    if (targetTime >= lastTime) return sortedAsc[sortedAsc.length - 1].price; // clamp forward (shouldn't normally happen for trailing growth)

    // Binary search for the last index with date <= targetTime
    let lo = 0, hi = sortedAsc.length - 1;
    while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (sortedAsc[mid].date.getTime() <= targetTime) {
            lo = mid;
        } else {
            hi = mid - 1;
        }
    }

    const before = sortedAsc[lo];
    const after = sortedAsc[Math.min(lo + 1, sortedAsc.length - 1)];

    if (before.date.getTime() === targetTime || after.date.getTime() === before.date.getTime()) {
        return before.price;
    }

    const span = after.date.getTime() - before.date.getTime();
    const frac = (targetTime - before.date.getTime()) / span;
    return before.price + (after.price - before.price) * frac;
}

function computeGrowthSeries(sortedAsc) {
    return sortedAsc.map(point => {
        const growth = {};
        for (const yrs of GROWTH_DURATIONS) {
            const pastDate = subYears(point.date, yrs);
            const pastPrice = interpolatePrice(sortedAsc, pastDate);
            growth[`growth${yrs}y`] =
                pastPrice === null || pastPrice === 0
                    ? null
                    : (point.price - pastPrice) / pastPrice;
        }
        return {
            date: point.date.toISOString().slice(0, 10),
            price: Math.round(point.price * 10000) / 10000,
            ...growth,
        };
    });
}

async function main() {
    const endDate = new Date();
    const startDate = subYears(endDate, YEARS_OF_HISTORY);

    console.log(`Fetching ${YEARS_OF_HISTORY}y of data for: ${SYMBOLS.join(', ')}`);
    console.log(`Range: ${startDate.toISOString().slice(0, 10)} -> ${endDate.toISOString().slice(0, 10)}`);

    const series = {};

    for (const symbol of SYMBOLS) {
        console.log(`Fetching ${symbol}...`);
        const raw = await fetchSymbol(symbol, startDate, endDate);

        // raw comes back sorted newest-first (per stocks.js); we want ascending.
        const ascending = raw
            .map(row => ({
                date: row.Date,
                // Prefer split/dividend-adjusted close so trailing growth reflects
                // total price return; fall back to raw Close if unavailable.
                // (Indices such as ^GSPC and ^VIX have no splits/dividends, so AdjClose == Close.)
                price: (row.AdjClose ?? row.Close),
            }))
            .filter(row => row.price !== null && row.price !== undefined && !Number.isNaN(row.price))
            .sort((a, b) => a.date.getTime() - b.date.getTime());

        console.log(`  -> ${ascending.length} bars (${ascending[0]?.date.toISOString().slice(0, 10)} to ${ascending[ascending.length - 1]?.date.toISOString().slice(0, 10)})`);

        series[symbol] = computeGrowthSeries(ascending);

        // Be polite to Yahoo's API between symbols.
        await sleep(750);
    }

    const output = {
        generatedAt: new Date().toISOString(),
        yearsOfHistory: YEARS_OF_HISTORY,
        interval: INTERVAL,
        growthDurationsYears: GROWTH_DURATIONS,
        symbols: SYMBOLS,
        series,
    };

    const githubPath = 'MajorIndicesData.js';
    const outPath = path.join(__dirname, githubPath);
    // Written without indentation: six symbols of daily data would otherwise
    // be ~7 MB, and every page that reads it has to download it all.
    const fileContent =
        `// Auto-generated by getMajorIndices.js on ${output.generatedAt}\n` +
        `// Do not edit by hand - re-run "node getMajorIndices.js" to refresh.\n` +
        `const STOCK_DATA = ${JSON.stringify(output)};\n`;
    fs.writeFileSync(outPath, fileContent, 'utf8');
    console.log(`\nWrote ${outPath}`);
    process.stdout.write(`\rUploading ${githubPath} to GitHub...`);
    const jsUploadResult = await uploadToGitHub("jeffreytsaoprivate/stocks", githubPath, fileContent);
    if (jsUploadResult) {
        console.error(`Failed to upload ${outPath}: ${jsUploadResult}`);
        return;
    } else {
        console.log(" Done.");
    }
    for (const symbol of SYMBOLS) {
        console.log(`  ${symbol}: ${series[symbol].length} points`);
    } 
}

main().catch(err => {
    console.error('Failed:', err);
    process.exit(1);
});

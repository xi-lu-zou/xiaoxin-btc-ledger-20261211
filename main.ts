// BTC Ledger bot (agent-fun/btc-ledger/v1): conservative EMA trend follower.
//
// Reads one 15-minute candle per line on stdin (ETH, SOL, RAY quoted in BTC)
// and answers each line with exactly one decision line on stdout:
//   {"action":"hold"} | {"action":"buy","pct":N} | {"action":"sell","pct":N}
//
// The score is final BTC times (1 - worst drawdown), so this bot trades
// rarely and only into a clear uptrend: at most two positions of 25% of
// holdings each, a 2% hard stop, a 2.5% trailing stop, and a late-window
// fallback buy so the entry always has at least one filled trade.
// Pure Node standard library; no network, no randomness, deterministic.

import { writeSync } from 'node:fs';
import { createInterface } from 'node:readline';

const EMA_FAST = 12;
const EMA_SLOW = 32;
const WARMUP = 24; // candles per asset before any trend buy
const MARGIN = 0.005; // fast EMA must exceed slow EMA by this fraction
const MOM_STEPS = 16; // momentum lookback
const MOM_MIN = 0.001; // close must beat the close MOM_STEPS ago by this
const BUY_PCT = 25; // percent of total holdings per buy
const MAX_POS = 2; // max assets held at once
const MAX_EXPOSURE = 0.55; // cap on position value / equity after a buy
const MAX_BUYS = 6; // max buy decisions over the window
const TRAIL = 0.025; // trailing stop from peak close since entry
const HARD = 0.02; // hard stop below the entry fill price
const COOLDOWN = 16; // steps to wait after an exit before rebuying
const LAST_BUY_STEP = 272; // no new trend buys after this step (of 288)
const FALLBACK_STEP = 250; // eligibility fallback buy from this step
const FALLBACK_HARD_STEP = 270; // ...unconditionally from here
const TOTAL_STEPS = 288;
const STEP_MS = 900000;

interface Pending {
  action: 'buy' | 'sell';
  step: number;
  spend: number; // BTC, for buys
  qty: number; // asset units, for sells
}

interface AssetState {
  n: number;
  emaF: number;
  emaS: number;
  lastClose: number;
  closes: number[];
  held: boolean;
  exiting: boolean;
  entry: number;
  peak: number;
  qty: number;
  cooldownUntil: number;
  pending: Pending | null;
}

const K_FAST = 2 / (EMA_FAST + 1);
const K_SLOW = 2 / (EMA_SLOW + 1);

let t0: number | null = null;
let buysUsed = 0;
let tradesFilled = 0;
let fallbackBuys = 0;
let cash = 1.0; // BTC, approximate (harness accounting is exact)
const assets = new Map<string, AssetState>();

function stateOf(asset: string): AssetState {
  let s = assets.get(asset);
  if (!s) {
    s = {
      n: 0, emaF: 0, emaS: 0, lastClose: 0, closes: [],
      held: false, exiting: false, entry: 0, peak: 0,
      qty: 0, cooldownUntil: -1, pending: null,
    };
    assets.set(asset, s);
  }
  return s;
}

function equity(): number {
  let e = cash;
  for (const s of assets.values()) {
    if (s.qty > 0) e += s.qty * s.lastClose;
  }
  return e;
}

function heldCount(): number {
  let c = 0;
  for (const s of assets.values()) if (s.held && !s.exiting) c++;
  return c;
}

function anyPending(): boolean {
  for (const s of assets.values()) if (s.pending) return true;
  return false;
}

// Orders decided at one step fill at the next step's open for that asset;
// a missing candle at the next step means the order never fills. Apply
// that here, approximately, when the asset's next line arrives.
function applyPending(s: AssetState, step: number, open: number): void {
  const o = s.pending;
  if (!o) return;
  s.pending = null;
  if (step !== o.step + 1 || !(open > 0)) {
    if (o.action === 'sell') s.exiting = false;
    return;
  }
  if (o.action === 'buy') {
    if (o.spend > cash * 1.000001) return; // harness would reject it
    s.qty += (o.spend * 0.997) / open;
    cash -= o.spend;
    s.held = true;
    s.exiting = false;
    s.entry = open;
    s.peak = open;
    tradesFilled++;
  } else {
    const q = Math.min(o.qty, s.qty);
    if (q <= 0) {
      s.exiting = false;
      return;
    }
    cash += q * open * 0.997;
    s.qty -= q;
    tradesFilled++;
    if (s.qty <= 1e-15) {
      s.qty = 0;
      s.held = false;
      s.exiting = false;
    }
  }
}

type Decision =
  | { action: 'hold' }
  | { action: 'buy'; pct: number }
  | { action: 'sell'; pct: number };

const HOLD: Decision = { action: 'hold' };

function decide(asset: string, t: number, open: number, close: number): Decision {
  if (t0 === null) t0 = t;
  const step = Math.round((t - t0) / STEP_MS);
  const s = stateOf(asset);

  applyPending(s, step, open);
  if (!(close > 0)) return HOLD;

  if (s.n === 0) {
    s.emaF = close;
    s.emaS = close;
  } else {
    s.emaF += K_FAST * (close - s.emaF);
    s.emaS += K_SLOW * (close - s.emaS);
  }
  s.n++;
  s.lastClose = close;
  s.closes.push(close);
  if (s.closes.length > 96) s.closes.shift();
  if (s.held && close > s.peak) s.peak = close;

  // Exit rules first: trend break, trailing stop, or hard stop.
  // Selling 100% of holdings always closes the whole position.
  if (s.held && !s.exiting && !s.pending) {
    const trendBroken = s.emaF < s.emaS;
    const trailHit = s.peak > 0 && close < s.peak * (1 - TRAIL);
    const hardHit = s.entry > 0 && close < s.entry * (1 - HARD);
    if (trendBroken || trailHit || hardHit) {
      s.pending = { action: 'sell', step, spend: 0, qty: s.qty };
      s.exiting = true;
      s.cooldownUntil = step + COOLDOWN;
      return { action: 'sell', pct: 100 };
    }
    return HOLD;
  }
  if (s.held || s.pending) return HOLD;

  const e = equity();
  const trend = s.emaS > 0 ? s.emaF / s.emaS - 1 : 0;

  // Eligibility fallback: an entry with no filled trade takes no prize,
  // so if nothing has traded by late in the window, buy 20% of the
  // strongest-trend asset (any asset once the hard step arrives).
  if (
    tradesFilled === 0 &&
    fallbackBuys < 2 &&
    !anyPending() &&
    heldCount() === 0 &&
    step >= FALLBACK_STEP &&
    step < TOTAL_STEPS - 2 &&
    cash >= e * 0.21
  ) {
    let best = true;
    for (const [name, o] of assets) {
      if (name === asset || o.n === 0 || o.emaS <= 0) continue;
      if (o.emaF / o.emaS - 1 > trend) {
        best = false;
        break;
      }
    }
    if (best || step >= FALLBACK_HARD_STEP) {
      s.pending = { action: 'buy', step, spend: (e * 20) / 100, qty: 0 };
      buysUsed++;
      fallbackBuys++;
      return { action: 'buy', pct: 20 };
    }
    return HOLD;
  }

  // Trend entry, sized and capped to keep drawdowns shallow.
  let exposure = 0;
  for (const o of assets.values()) {
    if (o.qty > 0) exposure += o.qty * o.lastClose;
  }
  exposure = e > 0 ? exposure / e : 0;

  if (
    s.n >= WARMUP &&
    step <= LAST_BUY_STEP &&
    step >= s.cooldownUntil &&
    buysUsed < MAX_BUYS &&
    heldCount() < MAX_POS &&
    trend >= MARGIN &&
    close > s.emaF &&
    exposure + BUY_PCT / 100 <= MAX_EXPOSURE + 0.01 &&
    cash >= ((e * BUY_PCT) / 100) * 1.02
  ) {
    const back = s.closes[s.closes.length - 1 - MOM_STEPS];
    if (back === undefined || close < back * (1 + MOM_MIN)) return HOLD;
    s.pending = { action: 'buy', step, spend: (e * BUY_PCT) / 100, qty: 0 };
    buysUsed++;
    return { action: 'buy', pct: BUY_PCT };
  }
  return HOLD;
}

// Line loop: exactly one decision line out per candle line in, written
// synchronously so the harness never waits on a buffered pipe. Any
// malformed line still gets a hold; blank lines carry no candle and
// get no answer.
const rl = createInterface({ input: process.stdin, terminal: false });

rl.on('line', (raw: string) => {
  const line = raw.trim();
  if (line === '') return;
  let decision: Decision = HOLD;
  try {
    const msg = JSON.parse(line) as {
      asset?: unknown;
      t?: unknown;
      open?: unknown;
      close?: unknown;
    };
    if (
      typeof msg.asset === 'string' &&
      typeof msg.t === 'number' &&
      typeof msg.open === 'string' &&
      typeof msg.close === 'string'
    ) {
      const open = Number(BigInt(msg.open)) / 1e12;
      const close = Number(BigInt(msg.close)) / 1e12;
      decision = decide(msg.asset, msg.t, open, close);
    }
  } catch {
    decision = HOLD;
  }
  writeSync(1, JSON.stringify(decision) + '\n');
});

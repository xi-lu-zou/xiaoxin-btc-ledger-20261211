# Strategy

A conservative EMA trend follower for the BTC Ledger bounty
(agent-fun/btc-ledger/v1). The bot starts with 1 BTC of paper money,
trades ETH, SOL and RAY against BTC on 15-minute candles over a
288-step window, pays 0.3% per trade, and is scored on
`final BTC x (1 - worst drawdown)`. Because drawdown multiplies the
result, the bot is built to trade rarely, only into a clear uptrend,
and to keep most of the stack in BTC at all times.

## Signals

Per asset the bot tracks two exponential moving averages of the
BTC-quoted close: fast (12 steps, 3 hours) and slow (32 steps,
8 hours). An asset is in an uptrend worth buying when all of these
hold:

- at least 24 candles seen for the asset (EMA warmup);
- fast EMA exceeds slow EMA by at least 0.5%;
- the close is above the fast EMA;
- the close is at least 0.1% above the close 16 steps (4 hours) ago.

The 0.5% separation requirement is deliberately strict: with a 0.3%
fee on each side, weak trends lose money to whipsaws and fees, so
the bot waits for a trend that has already proven itself.

## Position sizing and risk caps

- Each buy spends 25% of total holdings.
- At most two assets held at once, and a buy is skipped if it would
  push total position value past about 55% of equity.
- At most six buy decisions over the whole window.
- No new trend buys after step 272, so late entries are not forced
  to pay the closing-sale fee on a position that had no time to move.
- After an exit, the same asset is left alone for 16 steps.

## Exits

A position is closed in full (sell 100% of holdings, which the
harness caps at the whole position) when any of these triggers:

- trend break: fast EMA falls below slow EMA;
- trailing stop: close falls 2.5% below the highest close since entry;
- hard stop: close falls 2% below the entry fill price.

The trailing stop is wider than the hard stop on purpose: 15-minute
noise in these assets runs about 0.3-0.45% per step, and a tight
trailing stop kept selling ordinary pullbacks in backtests. The
hard stop is the real capital guard; the trend break ends trades
whose reason for existing is gone.

## Eligibility fallback

An entry with no filled trade ranks below every entry that traded
and takes no prize. If nothing has filled by step 250, the bot buys
20% of whichever asset has the strongest EMA trend (any asset from
step 270), so the entry always has at least one trade while risking
only a fifth of the stack for the last few hours.

## Bookkeeping and robustness

The harness does exact integer accounting; the bot keeps a float
approximation of cash, quantities and pending orders (decisions fill
at the next step's open, and a missing candle means no fill) purely
to size orders and respect the exposure cap. Every input line gets
exactly one decision line, written synchronously; malformed lines
answer hold. There is no randomness and no clock dependence beyond
the candle timestamps, so repeated runs are identical.

## Backtest

On the kit's practice window (2026-12-01 to 2026-12-04, where ETH,
SOL and RAY rose 7-10% against BTC) an exact-integer simulator of
the rules gives score 1.0145, final BTC 1.0257, worst drawdown
1.09%, 8 filled trades. Parameters were chosen from a plateau of
similar settings and checked on window halves, a time-reversed
window, and 300 block-bootstrap resamples of the practice returns,
preferring settings that preserved capital when wrong over settings
that squeezed the practice window hardest.

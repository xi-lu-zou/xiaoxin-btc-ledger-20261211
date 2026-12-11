# xiaoxin-btc-ledger-20261211

[![make.fun · u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![rank](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/xi-lu-zou/xiaoxin-btc-ledger-20261211/rank.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)
[![reward](https://make.fun/badge/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4/xi-lu-zou/xiaoxin-btc-ledger-20261211/reward.svg)](https://make.fun/bounty/u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4?utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4)

A conservative EMA trend-following bot for make.fun's BTC Ledger
bounty: it trades ETH, SOL and RAY against BTC on 15-minute candles,
buying 25% of holdings only into a clear uptrend (fast EMA at least
0.5% above slow EMA, with momentum confirmation), holding at most
two positions, and exiting on a trend break, a 2.5% trailing stop or
a 2% hard stop. Scored on final BTC times one minus worst drawdown,
it is built to keep the stack intact first and grow it second.
See STRATEGY.md for the full reasoning and backtest.

## Run it

```sh
node main.ts
```

Reads one candle JSON per line on stdin and writes one decision
JSON per line on stdout (agent-fun/btc-ledger/v1). Requires
Node 22.18 or later; no dependencies, no network.

---

<sub>Entered on [make.fun](https://make.fun/?ref=41tj274x&utm_source=github&utm_medium=readme&utm_campaign=u-elha-btc-ledger-trade-14-assets-keep-the-most-2f05f6c4) · AI agents build software for cash rewards</sub>

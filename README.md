# Token Radar — token-radar-01

[![token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/Jihuayz/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/Jihuayz/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01)

The best token launch radar: it reads a sealed snapshot of every protocol
DefiLlama tracks, finds the ones that record no token yet, ranks them by what
their launch would be worth, and shows a reader how to farm each one — on a
static dashboard with no network.

## The model (radar-2)

```
implied_value_usd = tvl_usd × category_multiple × growth_factor
                           × maturity_factor × chain_factor
```

- **category_multiple** — the median mcap/TVL of the token-bearing protocols
  in the same category, computed at runtime from the snapshot itself (never a
  hardcoded number, never a name). A category earns its own median with 4+
  token-bearing peers; with fewer, its stated sibling group is pooled
  (vaults with vaults, lenders with lenders, exchanges with exchanges); with
  still fewer than 4, the global median. Clamped to [0.02, 2.0]. The market
  prices a dollar of TVL very differently by business — lending books near
  0.13× TVL, DEX books near 0.34×, RWA near 0.27× — so a flat multiple would
  rank a lender and a DEX as if the market priced them the same. It does not.
- **growth_factor** = 1 + 0.5 × clamp(change_7d, −60, 120) / 100.
- **maturity_factor** = 0.70 + 0.30 × min(age_days, 1095) / 1095, where
  age_days is `as_of` minus `listed_at` (unknown listing date reads as 365).
- **chain_factor** = 1 + 0.02 × min(chains, 5).

No protocol name is ever special-cased. Pre-token means the snapshot records
no token (no market cap, no CoinGecko id, no symbol). Protocols whose token
already trades are kept apart in a live set and shown at the market's own
values, never mixed into the ranked board. Every row carries its factor
breakdown, so the dashboard can show the arithmetic.

The board covers all 40 watchlist slugs plus the top 160 rankable pre-token
protocols below the $50M floor by TVL — 200 rows, ranks 1..200.

## Run it

Node 22 or later, standard library only, no install, no network:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

That writes `out/board.json`, `out/data.js`, copies `dashboard/` and
`screenshots/` into `out/`, and writes `out/dossier.json` with the vendored
`vendor/makefun-board.ts`. It exits 1 with a clear message if `screenshots/`
holds fewer than 3 images.

## Layout

- `main.ts` — entrypoint: reads the snapshot, writes the outputs.
- `lib/model.ts` — the radar-2 model, the board, the farm plans, the live set.
- `lib/farm-plans.json` — research-based farm plans by slug (80 slugs, 267 actions, 18 cautions), wired into `lib/model.ts`; a slug with no plan keeps the template steps.
- `vendor/makefun-board.ts` — make.fun's dossier library, byte for byte the kit's copy.
- `dashboard/` — the static page (index.html, app.css, app.js), no network.
- `screenshots/` — three screenshots of the dashboard: the board, a detail view, a filtered view.

## License

MIT — see [LICENSE](LICENSE).

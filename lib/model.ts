// Token radar, model "radar-2": one sealed snapshot of the protocol universe in,
// one ranked board of pre-token protocols out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never the
// ceiling) plus the 160 strongest pre-token protocols below the watchlist floor,
// by TVL. A protocol is pre-token when its record carries no token (no market cap,
// no CoinGecko id, no symbol); protocols whose token already trades are kept apart
// in the live set and shown at the market's own values, never mixed into the board.

import { createRequire } from 'node:module';
//
// Implied value follows only from the snapshot's own figures. No protocol name is
// ever special-cased: the same function scores every row.
//
//   implied_value_usd = tvl_usd x category_multiple x growth_factor
//                              x maturity_factor x chain_factor
//
//   category_multiple
//     The MEDIAN mcap/TVL of the token-bearing protocols in the same category,
//     computed at runtime from this snapshot (never a hardcoded number, never a
//     name). A category earns its own median only when at least 4 token-bearing
//     protocols carry it; with fewer, the median is pooled over the category's
//     stated sibling group (vaults with vaults, lenders with lenders, exchanges
//     with exchanges); with still fewer than 4, the global median of all
//     token-bearing protocols. The multiple is clamped to [0.02, 2.0], so one
//     outlier market cap (a thin pair, a wrapped asset) cannot price the board.
//     Why a median: the market values a dollar of TVL very differently by
//     business — lending books trade near 0.13x TVL, DEX books near 0.34x, RWA
//     near 0.27x — and a flat multiple would rank a lender and a DEX as if the
//     market priced them the same. It does not.
//
//   growth_factor
//     g = clamp(change_7d, -60, 120) per cent (null change reads as 0).
//     growth_factor = 1 + 0.5 x g / 100, so a protocol growing 40% in a week
//     scores 1.20x and one shrinking 40% scores 0.80x. The clamp matters: the
//     snapshot's raw 7-day changes run from -73% to +4,448%, and an uncapped
//     spike would let one week's inflow buy the whole ranking.
//
//   maturity_factor
//     age_days = as_of minus listed_at, in whole days; unknown listing date
//     reads as 365 days. maturity_factor = 0.70 + 0.30 x min(age, 1095) / 1095,
//     so a protocol that has run three years with no token scores 1.00x and a
//     two-week-old one 0.70x. A long track record with no token is a launch
//     whose value the market has had time to build; a brand-new protocol has
//     had no time to earn it.
//
//   chain_factor
//     1 + 0.02 x min(chains, 5): a protocol live on five chains scores 1.10x,
//     a single-chain one 1.02x. Reach counts, but only a little — TVL and the
//     market's own pricing of the category do the real work.
//
// Every factor is exposed on each row (row.model) so the dashboard can show the
// arithmetic, and the dashboard's methodology text states this formula in full.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  /** Token-bearing peers needed before a category earns its own median. */
  min_peers: number;
  /** The category multiple is clamped to this range. */
  multiple_floor: number;
  multiple_cap: number;
  /** Growth is clamped to this 7-day change range, in per cent. */
  growth_floor: number;
  growth_cap: number;
  /** growth_factor = 1 + growth_weight x clamped change / 100. */
  growth_weight: number;
  /** maturity_factor runs from maturity_floor to 1 over maturity_days. */
  maturity_floor: number;
  maturity_days: number;
  /** Age in days assumed when listed_at is unknown. */
  unknown_age_days: number;
  /** chain_factor = 1 + chain_weight x min(chains, chain_cap). */
  chain_weight: number;
  chain_cap: number;
}

export const MODEL: ModelConstants = {
  min_peers: 4,
  multiple_floor: 0.02,
  multiple_cap: 2.0,
  growth_floor: -60,
  growth_cap: 120,
  growth_weight: 0.5,
  maturity_floor: 0.7,
  maturity_days: 1095,
  unknown_age_days: 365,
  chain_weight: 0.02,
  chain_cap: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    category_multiple: number;
    /** Where the multiple came from: the category's own median, its sibling group, or the global median. */
    multiple_source: 'own' | 'siblings' | 'global';
    /** How many token-bearing protocols the median was taken over. */
    multiple_peers: number;
    growth_pct: number;
    growth_factor: number;
    maturity_factor: number;
    chain_factor: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  category_multiple: number;
  multiple_source: 'own' | 'siblings' | 'global';
  growth_factor: number;
  maturity_factor: number;
  chain_factor: number;
  farm_steps: string[];
  /** True when the farm plan comes from lib/farm-plans.json research; false when it is the template plan. */
  farm_researched: boolean;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  /** The market's own mcap/TVL, for the comparables view. */
  mcap_tvl: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  methodology: string;
  category_multiples: Record<string, { multiple: number; source: 'own' | 'siblings' | 'global'; peers: number }>;
  global_multiple: number;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** The median of a non-empty list of numbers. */
function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * Sibling groups: categories that do the same kind of business, pooled only when
 * a category has too few token-bearing peers of its own to earn a median. The
 * groups are stated here, not derived from names, and a category belongs to at
 * most one group. Categories with no group fall back to the global median.
 */
export const SIBLING_GROUPS: Record<string, string[]> = {
  curators: ['Risk Curators', 'Onchain Capital Allocator', 'Yield Aggregator', 'Liquidity Manager'],
  lending: ['Lending', 'CDP', 'Collateral Management', 'Collateral Markets'],
  dex: ['Dexs', 'Derivatives', 'Options', 'Prediction Market', 'Leveraged Farming'],
  staking: ['Liquid Staking', 'Liquid Restaking', 'Restaking', 'Staking Pool'],
  bridges: ['Bridge', 'Canonical Bridge', 'Cross Chain Bridge'],
  rwa: ['RWA', 'Token Locker'],
  stable: ['Dual-Token Stablecoin', 'Stablecoin Wrapper'],
  yield: ['Yield', 'Farm'],
};

function siblingGroupOf(category: string | null): string[] | null {
  if (category === null) return null;
  for (const group of Object.values(SIBLING_GROUPS)) {
    if (group.includes(category)) return group;
  }
  return null;
}

/**
 * The category multiples for this snapshot: for every category present, the
 * median mcap/TVL of its token-bearing protocols, with the stated fallback
 * chain (own median -> sibling-group median -> global median), clamped to
 * [multiple_floor, multiple_cap]. Computed at runtime, from the snapshot
 * alone — the numbers change if the snapshot does.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): {
  byCategory: Map<string, { multiple: number; source: 'own' | 'siblings' | 'global'; peers: number }>;
  global: number;
} {
  const ratiosByCategory = new Map<string, number[]>();
  const allRatios: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = p.mcap_usd / p.tvl_usd;
    if (!Number.isFinite(ratio) || ratio <= 0) continue;
    allRatios.push(ratio);
    const key = p.category ?? '(none)';
    const list = ratiosByCategory.get(key);
    if (list === undefined) ratiosByCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const globalRaw = allRatios.length > 0 ? median(allRatios) : 1;
  const global = Math.min(model.multiple_cap, Math.max(model.multiple_floor, globalRaw));

  const clamp = (v: number): number => Math.min(model.multiple_cap, Math.max(model.multiple_floor, v));
  const byCategory = new Map<string, { multiple: number; source: 'own' | 'siblings' | 'global'; peers: number }>();
  const categories = new Set(snapshot.protocols.map((p) => p.category ?? '(none)'));
  for (const category of categories) {
    const own = ratiosByCategory.get(category) ?? [];
    if (own.length >= model.min_peers) {
      byCategory.set(category, { multiple: clamp(median(own)), source: 'own', peers: own.length });
      continue;
    }
    const group = siblingGroupOf(category === '(none)' ? null : category);
    if (group !== null) {
      const pooled = group.flatMap((c) => ratiosByCategory.get(c) ?? []);
      if (pooled.length >= model.min_peers) {
        byCategory.set(category, { multiple: clamp(median(pooled)), source: 'siblings', peers: pooled.length });
        continue;
      }
    }
    byCategory.set(category, { multiple: global, source: 'global', peers: allRatios.length });
  }
  return { byCategory, global };
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The four factors and the implied value one protocol gets under `model`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  multiples: { byCategory: Map<string, { multiple: number; source: 'own' | 'siblings' | 'global'; peers: number }>; global: number },
  model: ModelConstants,
): {
  implied: number;
  categoryMultiple: number;
  multipleSource: 'own' | 'siblings' | 'global';
  multiplePeers: number;
  growthPct: number;
  growthFactor: number;
  maturityFactor: number;
  chainFactor: number;
  age: number | null;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const entry = multiples.byCategory.get(protocol.category ?? '(none)');
  const categoryMultiple = entry?.multiple ?? multiples.global;
  const multipleSource = entry?.source ?? 'global';
  const multiplePeers = entry?.peers ?? 0;
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthFactor = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityFactor =
    model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * (1 - model.maturity_floor);
  const chainFactor = 1 + model.chain_weight * Math.min(protocol.chains.length, model.chain_cap);
  const implied = Math.max(1, Math.round(protocol.tvl_usd * categoryMultiple * growthFactor * maturityFactor * chainFactor));
  return { implied, categoryMultiple, multipleSource, multiplePeers, growthPct, growthFactor, maturityFactor, chainFactor, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const multiples = categoryMultiples(snapshot, model);
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor, by TVL, capped. Never a replacement
  // for a watchlist row: a chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const v = impliedValue(p, snapshot.as_of, multiples, model);
    return { p, v };
  });
  // Total order: implied value down, slug up as the tie-break, so the board is
  // deterministic and the gate's non-increasing rule always holds.
  scored.sort((a, b) => b.v.implied - a.v.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.v.age,
    implied_value_usd: s.v.implied,
    model: {
      category_multiple: round4(s.v.categoryMultiple),
      multiple_source: s.v.multipleSource,
      multiple_peers: s.v.multiplePeers,
      growth_pct: round4(s.v.growthPct),
      growth_factor: round4(s.v.growthFactor),
      maturity_factor: round4(s.v.maturityFactor),
      chain_factor: round4(s.v.chainFactor),
      age_days: s.v.age,
    },
    farm_steps: farmSteps(s.p, s.v.age).map(stepText),
  }));
}

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/** How many chains to touch, from the protocol's own chain count. */
function chainPlanFor(p: SnapshotProtocol): string {
  const n = p.chains.length;
  if (n <= 1) return `on ${chainOf(p)}`;
  const second = p.chains[1]!;
  return `on ${chainOf(p)} first, then repeat the same position on ${second} so the activity spans ${Math.min(n, 3)} chains`;
}

/**
 * The category's one action, in the words a farmer can follow. Derived from the
 * protocol's own category and chains, never from a hand-written list of names.
 */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator') || c.includes('yield aggregator'))
    return `Deposit $${capital} of USDC into a ${name} vault ${chainPlanFor(p)} and keep the vault shares.`;
  if (c.includes('rwa') || c.includes('token locker'))
    return `Mint $${capital} of ${name}'s yield-bearing asset ${chainPlanFor(p)} and hold it in the farming wallet.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Supply $${capital} of USDC to ${name} ${chainPlanFor(p)}, borrow no more than 40% against it, and keep the position open.`;
  if (c.includes('basis'))
    return `Deposit $${capital} of USDC into ${name}'s basis vault ${chainPlanFor(p)} and keep the position through one funding cycle.`;
  if (c.includes('restak'))
    return `Restake $${capital} of the chain's staking asset through ${name} ${chainPlanFor(p)} and keep the receipt token.`;
  if (c.includes('liquid staking') || c.includes('staking'))
    return `Stake $${capital} of the chain's staking asset through ${name} ${chainPlanFor(p)} and keep the receipt token.`;
  if (c.includes('dex') || c.includes('leveraged farm') || c.includes('liquidity manager'))
    return `Provide $${capital} of liquidity to ${name}'s main pool ${chainPlanFor(p)} in a narrow range and keep the position open.`;
  if (c.includes('derivative') || c.includes('perpetual') || c.includes('options'))
    return `Deposit $${capital} of USDC as margin on ${name} ${chainPlanFor(p)} and open one small hedged position.`;
  if (c.includes('bridge'))
    return `Bridge $${capital} of USDC to ${chain} through ${name}, then use the bridged funds inside its app so the transfer is not the only touch.`;
  if (c.includes('prediction'))
    return `Fund $${capital} and place one market position on ${name} ${chainPlanFor(p)}, then settle it rather than leaving it open.`;
  if (c.includes('insurance'))
    return `Buy $${capital} of cover from ${name} ${chainPlanFor(p)} and keep the policy for the full term.`;
  if (c.includes('stable'))
    return `Mint or deposit $${capital} of the stable asset through ${name} ${chainPlanFor(p)} and hold it in the farming wallet.`;
  if (c.includes('payment'))
    return `Route $${capital} of payments through ${name} ${chainPlanFor(p)} across two separate weeks.`;
  if (c.includes('yield') || c.includes('farm'))
    return `Deposit $${capital} of USDC into ${name}'s highest-yield vault ${chainPlanFor(p)} and keep the position open.`;
  if (c.includes('chain'))
    return `Bridge $${capital} of USDC onto ${name} ${chainPlanFor(p)} and use it in two of the chain's own apps.`;
  if (c.includes('governance'))
    return `Deposit $${capital} into ${name} ${chainPlanFor(p)} and vote in its next governance round.`;
  if (c.includes('cede'))
    return `Deposit $${capital} of USDC into ${name}'s custodial vault ${chainPlanFor(p)} and keep the position open.`;
  if (c.includes('index'))
    return `Buy $${capital} of the ${name} index token ${chainPlanFor(p)} and hold it in the farming wallet.`;
  if (c.includes('privacy'))
    return `Deposit $${capital} through ${name}'s private pool ${chainPlanFor(p)} and withdraw it to a fresh address.`;
  if (c.includes('launchpad'))
    return `Stake $${capital} through ${name} ${chainPlanFor(p)} to qualify for its next launch allocation.`;
  if (c.includes('nft'))
    return `List or buy one item worth about $${capital} on ${name} ${chainPlanFor(p)} and keep the receipt.`;
  if (c.includes('ai') || c.includes('decentralized ai'))
    return `Deposit $${capital} into ${name}'s compute or agent pool ${chainPlanFor(p)} and run one job through it.`;
  return `Deposit $${capital} of USDC into ${name} ${chainPlanFor(p)} and keep the position open.`;
}

/** The second, category-specific touch that proves the wallet is a user, not a deposit. */
function secondActionFor(p: SnapshotProtocol, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('curator') || c.includes('allocator'))
    return `Move a quarter of the vault position into a second ${name} vault with a different risk profile.`;
  if (c.includes('rwa'))
    return `Use the yield asset as collateral once, or transfer a small amount to a second wallet you control.`;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral'))
    return `Repay a small part of the borrow, then borrow again, so the loan history shows two cycles.`;
  if (c.includes('dex') || c.includes('leveraged farm'))
    return `Swap a small amount through ${name}'s router on ${chain} in a separate week from the deposit.`;
  if (c.includes('bridge'))
    return `Bridge a smaller amount back the other way a week later, so the wallet shows two-way flow.`;
  if (c.includes('restak') || c.includes('staking'))
    return `Delegate the receipt token once, or add a small top-up stake in the second month.`;
  if (c.includes('derivative') || c.includes('perpetual'))
    return `Close the hedge, then open a fresh one the following week at a different size.`;
  if (c.includes('basis'))
    return `Claim the vault's accrued yield once, then re-deposit it instead of withdrawing.`;
  if (c.includes('prediction'))
    return `Enter a second market on ${name} in a different category from the first.`;
  if (c.includes('insurance'))
    return `Renew or extend the cover once before it lapses.`;
  if (c.includes('payment'))
    return `Send a second, smaller payment to a different recipient through ${name}.`;
  if (c.includes('governance'))
    return `Vote in a second proposal, or delegate the voting power for one round.`;
  return `Make one more qualifying action inside ${name} in a different week from the first.`;
}

/** One research-based farm plan: the live actions with their own cost and time, plus a caution when the research says not to farm. */
export interface FarmPlan {
  actions: { a: string; c: string; t: string }[];
  caution: string | null;
}

/**
 * Research plans by slug, from lib/farm-plans.json (80 slugs, researched live
 * points programs, 267 actions, 18 cautions). A slug with no plan keeps the
 * template steps. A file that cannot be read means every slug falls back to
 * the template steps, so the board never fails on the research file.
 */
const FARM_PLANS: Record<string, FarmPlan> = loadFarmPlans();

function loadFarmPlans(): Record<string, FarmPlan> {
  try {
    const require = createRequire(import.meta.url);
    const raw = require('./farm-plans.json') as unknown;
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
    const out: Record<string, FarmPlan> = {};
    for (const [slug, value] of Object.entries(raw as Record<string, unknown>)) {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) continue;
      const v = value as Record<string, unknown>;
      if (!Array.isArray(v.actions)) continue;
      const actions = v.actions
        .filter((a): a is Record<string, unknown> => typeof a === 'object' && a !== null && !Array.isArray(a))
        .map((a) => ({
          a: typeof a.a === 'string' ? a.a : '',
          c: typeof a.c === 'string' ? a.c : '',
          t: typeof a.t === 'string' ? a.t : '',
        }))
        .filter((a) => a.a.length > 0);
      if (actions.length === 0) continue;
      out[slug] = { actions, caution: typeof v.caution === 'string' ? v.caution : null };
    }
    return out;
  } catch {
    return {};
  }
}

/**
 * A protocol's farm plan: each step is an action with a cost and a time. When
 * lib/farm-plans.json carries a research plan for the slug, the plan's live
 * actions replace the template's category-derived actions: a fresh-wallet safety
 * step, the research's caution first when it says not to farm, one step per
 * researched action with its own cost and time, then the claim check and the
 * farm log. A slug with no research plan keeps the template plan, derived
 * from its own record (category, chains, TVL, age), never from a hand-written
 * list of names.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const plan = FARM_PLANS[p.slug];
  if (plan !== undefined) {
    const steps: FarmStep[] = [
      {
        text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
        cost: 'under $3 of gas for the first transaction',
        time: '5 minutes',
      },
    ];
    if (plan.caution !== null) {
      steps.push({ text: plan.caution, cost: 'nothing to read', time: 'read before acting' });
    }
    for (const a of plan.actions) {
      steps.push({ text: a.a, cost: a.c, time: a.t });
    }
    steps.push(
      {
        text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
        cost: 'no fee to check, and never pay to claim',
        time: '10 minutes',
      },
      {
        text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
        cost: 'nothing but the log',
        time: '5 minutes',
      },
    );
    return steps;
  }
  const chain = chainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const second = secondActionFor(p, chain);
  const gas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'under $3 of gas for the first transaction',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and about $${gas} of gas`,
      time: '15 minutes to set up',
    },
    {
      text: `${second}`,
      cost: 'about $3 of gas',
      time: '10 minutes, in a different week from the first deposit',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log so you can repeat the position or unwind it.`,
      cost: 'nothing but the log',
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      mcap_tvl: p.mcap_usd !== null && p.tvl_usd > 0 ? round4(p.mcap_usd / p.tvl_usd) : null,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    category_multiple: row.model.category_multiple,
    multiple_source: row.model.multiple_source,
    growth_factor: row.model.growth_factor,
    maturity_factor: row.model.maturity_factor,
    chain_factor: row.model.chain_factor,
    farm_steps: row.farm_steps,
    farm_researched: FARM_PLANS[row.slug] !== undefined,
  };
}

/** The methodology text the dashboard prints, stating the model in full. */
export function methodologyText(radar: { global_multiple: number; category_multiples: Record<string, { multiple: number; source: 'own' | 'siblings' | 'global'; peers: number }> }): string {
  const lines = [
    'Model radar-2. implied_value_usd = tvl_usd x category_multiple x growth_factor x maturity_factor x chain_factor.',
    `category_multiple is the median mcap/TVL of the token-bearing protocols in the same category, computed at runtime from this snapshot (global median ${radar.global_multiple}); a category earns its own median with 4+ token-bearing peers, otherwise its stated sibling group is pooled, otherwise the global median. The multiple is clamped to [0.02, 2.0].`,
    'growth_factor = 1 + 0.5 x clamp(change_7d, -60, 120) / 100; a missing 7-day change reads as 0.',
    'maturity_factor = 0.70 + 0.30 x min(age_days, 1095) / 1095; age_days is as_of minus listed_at, and an unknown listing date reads as 365 days.',
    'chain_factor = 1 + 0.02 x min(chains, 5).',
    'No protocol name is ever special-cased. Pre-token means the snapshot records no token (no market cap, no CoinGecko id, no symbol); the live set shows protocols whose token already trades, at the market\u2019s own values, never mixed into the ranked board.',
  ];
  return lines.join('\n');
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const multiples = categoryMultiples(snapshot, model);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const categoryMultiplesOut: Record<string, { multiple: number; source: 'own' | 'siblings' | 'global'; peers: number }> = {};
  for (const [category, entry] of [...multiples.byCategory.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))) {
    categoryMultiplesOut[category] = { multiple: round4(entry.multiple), source: entry.source, peers: entry.peers };
  }
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    methodology: methodologyText({ global_multiple: round4(multiples.global), category_multiples: categoryMultiplesOut }),
    category_multiples: categoryMultiplesOut,
    global_multiple: round4(multiples.global),
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0 || r.implied_value_usd > 100_000_000_000_000) {
      return `${r.slug} has implied value ${r.implied_value_usd}`;
    }
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}

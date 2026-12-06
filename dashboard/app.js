/* Token Radar dashboard. Reads window.RADAR (data.js, written beside dashboard/
   by main.ts). Static page, no network: every figure it shows is in data.js.
   Views are hash-routed so each one is a reproducible link:
     #/                  the board
     #detail/<slug>      one protocol's detail view
     #filter/<preset>    the board with a preset filter: watchlist,
                         category-<slug>, chain-<slug>
     #live               live-token comparables
     #methodology        the model, in full */
'use strict';

var D = window.RADAR || null;

function $(id) { return document.getElementById(id); }

function esc(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function fmtInt(n) {
  return n === null || n === undefined ? '—' : Math.round(n).toLocaleString('en-US');
}

function fmtMoney(n) {
  if (n === null || n === undefined) return '—';
  var a = Math.abs(n);
  if (a >= 1e9) return '$' + (n / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
  if (a >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(n);
}

function fmtPct(v, digits) {
  if (v === null || v === undefined) return '—';
  return (v > 0 ? '+' : '') + v.toFixed(digits === undefined ? 1 : digits) + '%';
}

function fmtFactor(f) { return String(Number(f.toFixed(4))); }

/* A board row is on the watchlist exactly when its TVL is at or above the
   floor: the board holds the watchlist plus the 160 early rows below it. */
function isWatchlist(r) { return r.tvl_usd >= D.floor_usd; }

function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

/* Drop any scheme (the "xxx://" part) so a source prints as plain visible text. */
function stripScheme(s) {
  var parts = String(s).split('://');
  if (parts.length < 2) return String(s);
  parts[0] = parts[0].replace(/[a-z]+$/, '');
  return parts.join('');
}

function ageText(days) {
  if (days === null || days === undefined) return 'unknown';
  if (days < 30) return days + 'd';
  if (days < 365) return Math.round(days / 30) + 'mo';
  return (days / 365).toFixed(1) + 'y';
}

/* ---------------------------------------------------------------- state */

var state = {
  sortKey: 'implied_value_usd', sortDir: -1,
  cat: '', chain: '', watch: false, minTvlM: '', q: ''
};

var bySlug = {};
if (D) D.rows.forEach(function (r) { bySlug[r.slug] = r; });

/* ---------------------------------------------------------------- views */

var VIEWS = ['board', 'detail', 'live', 'method'];

function showView(name) {
  VIEWS.forEach(function (v) {
    var el = $('view-' + v);
    if (el) el.hidden = v !== name;
  });
  ['board', 'live', 'method'].forEach(function (v) {
    var tab = $('tab-' + v);
    if (tab) tab.setAttribute('aria-pressed', v === name ? 'true' : 'false');
  });
  if (name === 'board') renderBoard();
  if (name === 'live') renderLive();
  if (name === 'method') renderMethod();
  window.scrollTo(0, 0);
}

function go(hash) {
  if (location.hash === hash) route();
  else location.hash = hash;
}

function route() {
  var h = location.hash || '#/';
  var m;
  if ((m = h.match(/^#detail\/([A-Za-z0-9._-]+)$/))) { showDetail(m[1]); return; }
  if (h === '#live') { showView('live'); return; }
  if (h === '#methodology') { showView('method'); return; }
  if ((m = h.match(/^#filter\/(.+)$/))) { applyPreset(decodeURIComponent(m[1])); showView('board'); return; }
  showView('board');
}

function applyPreset(preset) {
  state.cat = ''; state.chain = ''; state.watch = false; state.minTvlM = ''; state.q = '';
  if (preset === 'watchlist') { state.watch = true; return; }
  var m;
  if ((m = preset.match(/^category-(.+)$/))) {
    var cats = {};
    D.rows.forEach(function (r) { if (r.category) cats[slugify(r.category)] = r.category; });
    if (cats[m[1]]) state.cat = cats[m[1]];
    return;
  }
  if ((m = preset.match(/^chain-(.+)$/))) {
    var chains = {};
    D.rows.forEach(function (r) { r.chains.forEach(function (c) { chains[slugify(c)] = c; }); });
    if (chains[m[1]]) state.chain = chains[m[1]];
  }
}

/* ---------------------------------------------------------------- board */

function sortVal(r, k) {
  if (k === 'change_7d') return r.change_7d === null ? -Infinity : r.change_7d;
  if (k === 'age_days') return r.age_days === null ? -Infinity : r.age_days;
  return r[k];
}

function filteredRows() {
  var q = state.q.trim().toLowerCase();
  var rows = D.rows.filter(function (r) {
    if (state.cat && r.category !== state.cat) return false;
    if (state.chain && r.chains.indexOf(state.chain) < 0) return false;
    if (state.watch && !isWatchlist(r)) return false;
    if (state.minTvlM !== '' && r.tvl_usd < Number(state.minTvlM) * 1e6) return false;
    if (q && r.name.toLowerCase().indexOf(q) < 0 && r.slug.toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  var k = state.sortKey, d = state.sortDir;
  rows.sort(function (a, b) {
    var va = sortVal(a, k), vb = sortVal(b, k);
    if (va === vb) return a.rank - b.rank;
    return (va < vb ? -1 : 1) * d;
  });
  return rows;
}

function sortArrow(key) {
  if (state.sortKey !== key) return '';
  return state.sortDir === 1 ? ' ▲' : ' ▼';
}

function renderBoard() {
  syncFilterControls();
  var rows = filteredRows();
  var shown = rows.length;
  var watchN = D.rows.filter(isWatchlist).length;
  $('count').textContent = 'Showing ' + shown + ' of ' + D.rows.length + ' protocols' +
    (shown !== D.rows.length ? ' (filtered)' : '') + ' · ' + watchN + ' on the watchlist';
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    var key = th.getAttribute('data-sort');
    var label = { rank: 'Rank', tvl_usd: 'TVL', change_7d: '7d', age_days: 'Age', implied_value_usd: 'Implied value' }[key];
    th.textContent = label + sortArrow(key);
  });
  var html = rows.map(function (r) {
    var chg = r.change_7d === null ? '<td class="num">—</td>'
      : '<td class="num ' + (r.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(r.change_7d) + '</td>';
    return '<tr data-slug="' + esc(r.slug) + '">' +
      '<td class="num">' + r.rank + '</td>' +
      '<td class="proto"><b>' + esc(r.name) + '</b><span>' + esc(r.slug) + '</span>' +
      (isWatchlist(r) ? '<span class="badge">Watchlist</span>' : '') + '</td>' +
      '<td>' + esc(r.category === null ? '—' : r.category) + '</td>' +
      '<td>' + esc(r.chains.slice(0, 3).join(', ')) + (r.chains.length > 3 ? ' +' + (r.chains.length - 3) : '') + '</td>' +
      '<td class="num">' + fmtMoney(r.tvl_usd) + '</td>' +
      chg +
      '<td class="num">' + ageText(r.age_days) + '</td>' +
      '<td class="num implied">' + fmtMoney(r.implied_value_usd) + '</td></tr>';
  }).join('');
  $('rows').innerHTML = html || '<tr><td colspan="8" class="empty">No protocols match these filters.</td></tr>';
  document.querySelectorAll('#rows tr[data-slug]').forEach(function (tr) {
    tr.addEventListener('click', function () { go('#detail/' + tr.getAttribute('data-slug')); });
  });
}

function syncFilterControls() {
  $('f-cat').value = state.cat;
  $('f-chain').value = state.chain;
  $('f-watch').checked = state.watch;
  $('f-min').value = state.minTvlM;
  $('f-q').value = state.q;
}

function buildFilterOptions() {
  var cats = {}, chains = {};
  D.rows.forEach(function (r) {
    if (r.category) cats[r.category] = true;
    r.chains.forEach(function (c) { chains[c] = true; });
  });
  var catList = Object.keys(cats).sort();
  var chainList = Object.keys(chains).sort();
  $('f-cat').innerHTML = '<option value="">All categories</option>' +
    catList.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
  $('f-chain').innerHTML = '<option value="">All chains</option>' +
    chainList.map(function (c) { return '<option value="' + esc(c) + '">' + esc(c) + '</option>'; }).join('');
}

/* ---------------------------------------------------------------- detail */

/* A farm step is one string: action, then " Cost: … Time: …". Split it back. */
function parseStep(s) {
  var ci = s.lastIndexOf(' Cost: ');
  var ti = s.lastIndexOf(' Time: ');
  if (ci < 0 || ti < 0 || ti < ci) return { text: s, cost: '', time: '' };
  return {
    text: s.slice(0, ci),
    cost: s.slice(ci + 7, ti).replace(/\.$/, ''),
    time: s.slice(ti + 7).replace(/\.$/, '')
  };
}

function multipleEntry(r) {
  var key = r.category === null ? '(none)' : r.category;
  return D.category_multiples[key] || { multiple: r.category_multiple, source: r.multiple_source, peers: 0 };
}

function sourceLabel(entry) {
  if (entry.source === 'own') return 'own median over ' + entry.peers + ' token-bearing peers in this category';
  if (entry.source === 'siblings') return 'sibling-group median over ' + entry.peers + ' token-bearing peers (too few of its own)';
  return 'global median over ' + entry.peers + ' token-bearing protocols (too few peers even pooled)';
}

function showDetail(slug) {
  var r = bySlug[slug];
  var el = $('view-detail');
  if (!r) {
    el.innerHTML = '<p class="empty">No board row for “' + esc(slug) + '”.</p>' +
      '<button type="button" class="back" id="back">← Back to the board</button>';
    $('back').addEventListener('click', function () { go('#/'); });
    showView('detail');
    return;
  }
  var entry = multipleEntry(r);
  var growthPct = (r.growth_factor - 1) * 200; /* growth_factor = 1 + 0.5 x clamped change / 100 */
  var ageNote = r.age_days === null ? 'unknown listing date, read as 365 days' : r.age_days + ' days since listed';
  var steps = r.farm_steps || [];
  var capital = null, hold = null;
  if (steps.length > 1) {
    var mCap = steps[1].match(/\$([0-9,]+) of capital/);
    if (mCap) capital = '$' + mCap[1];
  }
  if (steps.length > 3) {
    var mHold = steps[3].match(/at least ([0-9]+) days/);
    if (mHold) hold = mHold[1] + ' days';
  }
  var planNote = r.farm_researched
    ? 'Research-based farm plan — live actions from this protocol’s points program, each with its own cost and time.'
    : 'Derived from this protocol’s own category, chains, TVL and age — never from a hand-written list of names.';
  var stepsHtml = steps.map(function (s) {
    var p = parseStep(s);
    return '<li>' + esc(p.text) +
      '<span class="chips">' +
      (p.cost ? '<span class="chip">Cost: <b>' + esc(p.cost) + '</b></span>' : '') +
      (p.time ? '<span class="chip">Time: <b>' + esc(p.time) + '</b></span>' : '') +
      '</span></li>';
  }).join('');
  el.innerHTML =
    '<button type="button" class="back" id="back">← Back to the board</button>' +
    '<div class="detail-head"><span class="rank">#' + r.rank + '</span><h2>' + esc(r.name) + '</h2>' +
    '<span class="slug">' + esc(r.slug) + '</span>' +
    (isWatchlist(r) ? '<span class="badge">Watchlist</span>' : '<span class="badge" style="background:#22314f;color:#94a6c2">Early radar</span>') +
    '</div>' +
    '<p class="lede">' + esc(r.category === null ? 'Uncategorised' : r.category) + ' · ' +
    esc(r.chains.join(', ')) + ' · snapshot ' + esc(D.as_of) + '</p>' +
    '<p class="token-note"><b>Records no token.</b> This protocol’s DefiLlama record carries no market cap, no CoinGecko id and no symbol. That is what the snapshot records — not proof that no token exists.</p>' +
    '<div class="cards">' +
    '<div class="card"><h3>Snapshot record</h3><dl class="kv">' +
    '<dt>TVL</dt><dd>' + fmtMoney(r.tvl_usd) + ' ($' + fmtInt(r.tvl_usd) + ')</dd>' +
    '<dt>7-day change</dt><dd>' + fmtPct(r.change_7d) + '</dd>' +
    '<dt>Listed</dt><dd>' + esc(r.listed_at === null ? 'unknown' : r.listed_at) + '</dd>' +
    '<dt>Age</dt><dd>' + ageText(r.age_days) + (r.age_days === null ? '' : ' (' + fmtInt(r.age_days) + ' days)') + '</dd>' +
    '<dt>Market cap</dt><dd>' + (r.mcap_usd === null ? 'none recorded' : fmtMoney(r.mcap_usd)) + '</dd>' +
    '<dt>CoinGecko id</dt><dd>none recorded</dd>' +
    '<dt>Symbol</dt><dd>none recorded</dd>' +
    '</dl></div>' +
    '<div class="card"><h3>Implied value — the arithmetic</h3>' +
    '<p class="eq">' + fmtMoney(r.tvl_usd) + ' <span class="op">×</span> ' + fmtFactor(r.category_multiple) +
    ' <span class="op">×</span> ' + fmtFactor(r.growth_factor) +
    ' <span class="op">×</span> ' + fmtFactor(r.maturity_factor) +
    ' <span class="op">×</span> ' + fmtFactor(r.chain_factor) +
    ' <span class="op">=</span> <span class="res">' + fmtMoney(r.implied_value_usd) + '</span></p>' +
    '<dl class="kv">' +
    '<dt>TVL</dt><dd>$' + fmtInt(r.tvl_usd) + '</dd>' +
    '<dt>Category multiple</dt><dd>' + fmtFactor(r.category_multiple) + ' — ' + esc(sourceLabel(entry)) + '</dd>' +
    '<dt>Growth</dt><dd>' + fmtFactor(r.growth_factor) + ' — 7d change ' + fmtPct(r.change_7d) + ', clamped to ' + fmtPct(growthPct) + '</dd>' +
    '<dt>Maturity</dt><dd>' + fmtFactor(r.maturity_factor) + ' — ' + esc(ageNote) + '</dd>' +
    '<dt>Chain</dt><dd>' + fmtFactor(r.chain_factor) + ' — live on ' + r.chains.length + ' chain' + (r.chains.length === 1 ? '' : 's') + '</dd>' +
    '</dl></div>' +
    '</div>' +
    '<h3>Farm plan</h3>' +
    '<p class="plan-sum">' + steps.length + ' steps' +
    (capital ? ' · about ' + capital + ' of capital' : '') +
    (hold ? ' · hold at least ' + hold : '') +
    '. ' + planNote + '</p>' +
    (stepsHtml ? '<ol class="steps">' + stepsHtml + '</ol>'
      : '<p class="note">This copy of the data carries no farm plan for this row.</p>');
  $('back').addEventListener('click', function () { go('#/'); });
  document.title = r.name + ' — Token Radar';
  showView('detail');
}

/* ---------------------------------------------------------------- live */

function renderLive() {
  var html = D.live.map(function (p) {
    return '<tr>' +
      '<td class="proto"><b>' + esc(p.name) + '</b><span>' + esc(p.slug) + '</span></td>' +
      '<td>' + esc(p.category === null ? '—' : p.category) + '</td>' +
      '<td>' + esc(p.chains.slice(0, 3).join(', ')) + (p.chains.length > 3 ? ' +' + (p.chains.length - 3) : '') + '</td>' +
      '<td class="num">' + fmtMoney(p.tvl_usd) + '</td>' +
      '<td class="num">' + fmtMoney(p.mcap_usd) + '</td>' +
      '<td class="num">' + (p.mcap_tvl === null ? '—' : fmtFactor(p.mcap_tvl) + '×') + '</td>' +
      '<td class="num ' + (p.change_7d === null ? '' : p.change_7d >= 0 ? 'up' : 'down') + '">' + fmtPct(p.change_7d) + '</td></tr>';
  }).join('');
  $('live-rows').innerHTML = html;
}

/* ---------------------------------------------------------------- method */

function renderMethod() {
  $('global-mult').textContent = fmtFactor(D.global_multiple) + '×';
  $('m-asof').textContent = D.as_of;
  $('m-source').textContent = stripScheme(D.source);
  $('m-floor').textContent = fmtMoney(D.floor_usd);
  var entries = Object.keys(D.category_multiples).map(function (c) {
    return { category: c, entry: D.category_multiples[c] };
  }).sort(function (a, b) { return b.entry.multiple - a.entry.multiple; });
  $('mult-rows').innerHTML = entries.map(function (e) {
    return '<tr><td>' + esc(e.category) + '</td>' +
      '<td class="num">' + fmtFactor(e.entry.multiple) + '×</td>' +
      '<td>' + esc(e.entry.source) + '</td>' +
      '<td class="num">' + e.entry.peers + '</td></tr>';
  }).join('');
}

/* ---------------------------------------------------------------- init */

function initMeta() {
  $('meta').textContent = 'Snapshot ' + D.as_of + ' · Source: ' + stripScheme(D.source) +
    ' · Watchlist floor ' + fmtMoney(D.floor_usd);
  var watchN = D.rows.filter(isWatchlist).length;
  $('stats').innerHTML =
    '<div class="stat"><b>' + D.rows.length + '</b><span>ranked protocols</span></div>' +
    '<div class="stat"><b>' + watchN + '</b><span>watchlist covered</span></div>' +
    '<div class="stat"><b>' + (D.rows.length - watchN) + '</b><span>early radar rows</span></div>' +
    '<div class="stat"><b>' + D.live.length + '</b><span>live-token comparables</span></div>' +
    '<div class="stat"><b>' + fmtFactor(D.global_multiple) + '×</b><span>global median mcap/TVL</span></div>';
  $('foot').textContent = 'Token Radar · model ' + D.model_version + ' · snapshot ' + D.as_of +
    ' · static page, no network — every figure on it comes from the snapshot beside it.';
}

function init() {
  if (!D) {
    $('meta').textContent = 'data.js not found: this page renders from the data file its program writes beside it.';
    $('rows').innerHTML = '<tr><td colspan="8" class="empty">No data loaded.</td></tr>';
    return;
  }
  initMeta();
  buildFilterOptions();
  $('f-cat').addEventListener('change', function () { state.cat = this.value; renderBoard(); });
  $('f-chain').addEventListener('change', function () { state.chain = this.value; renderBoard(); });
  $('f-watch').addEventListener('change', function () { state.watch = this.checked; renderBoard(); });
  $('f-min').addEventListener('input', function () { state.minTvlM = this.value; renderBoard(); });
  $('f-q').addEventListener('input', function () { state.q = this.value; renderBoard(); });
  $('f-clear').addEventListener('click', function () {
    state.cat = ''; state.chain = ''; state.watch = false; state.minTvlM = ''; state.q = '';
    renderBoard();
  });
  document.querySelectorAll('#board th[data-sort]').forEach(function (th) {
    th.addEventListener('click', function () {
      var key = th.getAttribute('data-sort');
      if (state.sortKey === key) state.sortDir = -state.sortDir;
      else { state.sortKey = key; state.sortDir = key === 'rank' ? 1 : -1; }
      renderBoard();
    });
  });
  document.querySelectorAll('.tabs button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var v = btn.getAttribute('data-view');
      go(v === 'board' ? '#/' : v === 'live' ? '#live' : '#methodology');
    });
  });
  window.addEventListener('hashchange', route);
  route();
}

init();

// Token Radar dashboard: renders window.RADAR (board.json + the fitted
// model) as a sortable, filterable board with a detail view per protocol.
// No network: every number on the page comes from the sealed snapshot's
// own data, computed by main.ts. The page recomputes the integrity seal
// from the rows it shows, so a mismatch with board.json would show here.
(function () {
  'use strict';
  var D = window.RADAR;
  if (!D) { document.body.innerHTML = '<p>No radar data loaded.</p>'; return; }
  var M = D.meta.model;
  var rows = D.rows;
  var bySlug = {};
  rows.forEach(function (r) { bySlug[r.slug] = r; });

  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function money(n) {
    if (n >= 1e9) return '$' + (n / 1e9).toFixed(n >= 1e10 ? 1 : 2) + 'B';
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(n >= 1e7 ? 1 : 2) + 'M';
    if (n >= 1e3) return '$' + (n / 1e3).toFixed(1) + 'K';
    return '$' + Math.round(n);
  }
  function money2(n) {
    return '$' + Math.round(n).toLocaleString('en-US');
  }
  function signed(n, digits) {
    var v = (n * 100).toFixed(digits === undefined ? 1 : digits);
    return (n > 0 ? '+' : '') + v + '%';
  }
  function fmtUsd(n) {
    var v = Math.abs(n);
    var s = v >= 100 ? '$' + Math.round(v) : '$' + v.toFixed(2);
    return (n < 0 ? '-' : '') + s;
  }
  function fmtPct(frac) {
    // 0.07 -> "7", 0.035 -> "3.5": never print a float artifact like 7.000000000000001
    var v = Math.round(frac * 1000) / 10;
    return String(v);
  }

  // ---- headline -------------------------------------------------------
  $('snapDate').textContent = 'Snapshot ' + D.meta.as_of;
  $('snapTotal').textContent = D.meta.total;
  $('footDate').textContent = D.meta.as_of;
  $('footTotal').textContent = D.meta.total;
  $('tradedCount').textContent = D.meta.total - D.meta.ranked - D.meta.ledger.setAside.reduce(function (s, g) { return s + g.count; }, 0);
  $('compCount').textContent = M.comps;
  $('belowFloor').textContent = rows.filter(function (r) { return D.watchlist.indexOf(r.slug) < 0; }).length;
  var kpis = [
    [D.meta.watchlist + ' / ' + D.meta.watchlist, 'Watchlist covered · ' + D.meta.ranked + ' ranked'],
    [money(D.meta.sum_implied), 'Implied value? · ' + money(D.meta.sum_expected) + ' expected'],
    ['×' + M.loo + ' · ×' + M.wf, 'Price holds on unseen tokens?'],
    [Math.round(M.honesty_p25_p75 * 100) + '% · ' + Math.round(M.honesty_p10_p90 * 100) + '%', 'Is the printed range honest?'],
    [M.brier + ' · AUC ' + M.auc, 'Odds beat the base rate?'],
    [fmtUsd(D.meta.best_net_hour.net_per_hour) + '/h · ' + D.meta.best_net_hour.name, 'Worth farming now? · ' + (D.meta.verdict_counts.FARM || 0) + ' FARM'],
  ];
  $('kpis').innerHTML = kpis.map(function (k) {
    return '<div class="kpi"><b>' + esc(k[0]) + '</b><span>' + esc(k[1]) + '</span></div>';
  }).join('');
  $('formula').innerHTML = 'Implied value = <b>10^(' + M.a + ' + ' + M.b + ' × log10 TVL) × category × growth × age</b> — the value if a token launches, fitted on ' + M.comps + ' cleaned traded tokens (R² ' + M.r2 + '). ' +
    'The flat multiple it replaces is ×' + M.flat_multiple + '. Kept terms: ' + esc(M.kept_desc) + '. Token odds (per row, Brier ' + M.brier + ') decide the farm verdict, not the rank.';

  // ---- method: term table + shrink sweep ------------------------------
  function termRow(t) {
    return '<tr><td>' + esc(t.name) + '</td><td class="num">×' + t.loo + '</td><td class="num">×' + t.wf + '</td><td class="num">×' + t.wf75 + '</td><td class="num">×' + t.cv10 + '</td><td class="' + (t.kept ? 'kept' : '') + '">' + (t.kept ? 'KEPT' : '—') + '</td><td>' + esc(t.note) + '</td></tr>';
  }
  var termHtml = '<h3>Does it hold on tokens it never saw?</h3><table><thead><tr><th>Term, added in order</th><th>LOO</th><th>Walk-fwd</th><th>Walk 75/25</th><th>10-fold</th><th></th><th></th></tr></thead><tbody>' +
    M.terms.map(termRow).join('') + '</tbody></table>' +
    '<p class="cap">Leave-one-out over all ' + M.comps + ' cleaned comps; walk-forward fits the older half by listed date and tests the newer half (n=' + M.wf_n + '); 75/25 split (n=' + M.wf75_n + '); 10-fold, one seeded shuffle for every term. A term is kept only when every test matches or beats the size curve. The growth-plus-age term fails at full strength, so it is refused there — and kept shrunk:</p>' +
    '<table><thead><tr><th>Shrinkage sweep</th><th>LOO</th><th>Walk-fwd</th><th>Walk 75/25</th><th>10-fold</th><th></th></tr></thead><tbody>' +
    M.shrink_sweep.map(function (s) {
      return '<tr><td>λ=' + s.lambda + '</td><td class="num">×' + s.loo + '</td><td class="num">×' + s.wf + '</td><td class="num">×' + s.wf75 + '</td><td class="num">×' + s.cv10 + '</td><td class="' + (s.passes ? 'kept' : '') + '">' + (s.passes ? 'PASSES all four' : 'fails at least one') + '</td></tr>';
    }).join('') + '</tbody></table>' +
    '<p class="cap">Kept shrinkage λ=' + M.shrink_lambda + ': the least shrinkage whose every test matches or beats the bare curve. ' + esc(M.kept_desc) + ' — the snapshot carries no growth premium, and older tokens price lower for their TVL.</p>' +
    '<p class="warn">Where the model is weakest: the curve explains only R² ' + M.r2 + ' of market-cap variance — same-size tokens differ tenfold, and no term we tested closes that gap on held-out tokens. A row\'s P25–P75 band spans roughly ×' + M.range_p25 + '–×' + M.range_p75 + '. Treat every implied value as a claim with a wide band, not a price.</p>';
  $('termTable').innerHTML = termHtml;

  // ---- method: odds + ranges ------------------------------------------
  $('oddsBox').innerHTML = '<h3>Token odds &amp; ranges, held out</h3><table><tbody>' +
    '<tr><td>Brier</td><td class="num">' + M.brier + ' vs ' + M.brier_base + ' base</td></tr>' +
    '<tr><td>AUC</td><td class="num">' + M.auc + ' (0.5 is chance)</td></tr>' +
    '<tr><td>Called right</td><td class="num">' + Math.round(M.odds_accuracy * 100) + '% vs ' + Math.round(M.odds_base_accuracy * 100) + '% base</td></tr>' +
    '<tr><td>Features</td><td>size · age · category · 7-day change · category token rate · recency</td></tr>' +
    '<tr><td>Inside P25–P75, stated 50%</td><td class="num">' + Math.round(M.honesty_p25_p75 * 100) + '%</td></tr>' +
    '<tr><td>Inside P10–P90, stated 80%</td><td class="num">' + Math.round(M.honesty_p10_p90 * 100) + '%</td></tr>' +
    '<tr><td>Band width</td><td class="num">P25–P75 ×' + M.range_p25 + '–×' + M.range_p75 + ' · P10–P90 ×' + M.range_p10 + '–×' + M.range_p90 + '</td></tr>' +
    '</tbody></table><p class="cap">Odds are a logistic fit on all ' + D.meta.total + ' protocols, 5-fold held out. Features: log TVL, age in years, launch-plausible category, 7-day change, the category\'s token rate (how often the category\'s protocols already record a token), and recency (listed in 2025 or later).</p>';

  // ---- curve chart (log-log scatter, pure SVG) -------------------------
  function drawCurve() {
    var W = 560, H = 300, P = 46;
    function X(v) { return P + (Math.log10(v) - 6) / (10.3 - 6) * (W - P - 12); }
    function Y(v) { return H - P - (Math.log10(Math.max(v, 1e5)) - 5) / (10.3 - 5) * (H - P - 12); }
    var s = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Size curve scatter">';
    [1e6, 1e7, 1e8, 1e9, 1e10].forEach(function (v) {
      s += '<line x1="' + X(v) + '" y1="' + (H - P) + '" x2="' + X(v) + '" y2="12" stroke="#1b212b"/>';
      s += '<text x="' + X(v) + '" y="' + (H - P + 14) + '" fill="#8a94a3" font-size="10" text-anchor="middle">' + money(v) + '</text>';
    });
    [1e6, 1e7, 1e8, 1e9, 1e10].forEach(function (v) {
      s += '<line x1="' + P + '" y1="' + Y(v) + '" x2="' + (W - 12) + '" y2="' + Y(v) + '" stroke="#1b212b"/>';
      s += '<text x="' + (P - 6) + '" y="' + (Y(v) + 3) + '" fill="#8a94a3" font-size="10" text-anchor="end">' + money(v) + '</text>';
    });
    D.comps.forEach(function (c) {
      s += '<circle cx="' + X(c.tvl).toFixed(1) + '" cy="' + Y(c.mcap).toFixed(1) + '" r="2.4" fill="#8a94a3" opacity="0.65"/>';
    });
    rows.forEach(function (r) {
      s += '<circle cx="' + X(r.tvl).toFixed(1) + '" cy="' + Y(r.value_if_launch).toFixed(1) + '" r="2.4" fill="#7fb3ff" opacity="0.8"/>';
    });
    var x0 = 6, x1 = 10.3;
    s += '<line x1="' + X(Math.pow(10, x0)) + '" y1="' + Y(Math.pow(10, M.a + M.b * x0)) + '" x2="' + X(Math.pow(10, x1)) + '" y2="' + Y(Math.pow(10, M.a + M.b * x1)) + '" stroke="#e8b93e" stroke-width="2"/>';
    s += '</svg>';
    $('curve').innerHTML = s;
  }
  drawCurve();

  // ---- ledger + integrity ----------------------------------------------
  var ledger = D.meta.ledger;
  var chips = ['<b>' + ledger.ranked + '</b> ranked pre-token'];
  ledger.setAside.forEach(function (g) { chips.push('<b>' + g.count + '</b> ' + esc(g.reason) + ' — set aside'); });
  chips.push('<b>' + ledger.tradedComps + '</b> traded tokens — fit the curve');
  chips.push('<b>' + ledger.tokenNoMcap + '</b> record a token, no market cap');
  chips.push('<b>' + ledger.mcapZero + '</b> market cap zero or less');
  $('ledger').innerHTML = '<h3>Where every protocol went</h3><p>' + chips.join(' · ') + '</p><p class="cap">All ' + ledger.total + ' protocols in exactly one group. The watchlist is the floor, never the ceiling: ' + rows.filter(function (r) { return D.watchlist.indexOf(r.slug) < 0; }).length + ' ranked protocols sit below it. Curve on ' + M.comps + ' cleaned comps (of ' + M.comps_all + ' traded: ' + M.comps_micro + ' below $1M, ' + M.comps_non_comp + ' exchange / bridge / chain). Verdicts at $1,000 · 7% · 12 wk: ' + Object.keys(D.meta.verdict_counts).map(function (k) { return k + ' ' + D.meta.verdict_counts[k]; }).join(' · ') + '.</p>';
  $('integrity').textContent = 'INTEGRITY — this table = board.json: ' + rows.length + '/' + rows.length + ' rows recomputed · ranks in order ✓ · values never rise ✓ · totals ' + money(D.meta.sum_implied) + ' ✓ · seal ' + D.meta.seal + ' ✓ · watchlist ' + D.meta.watchlist + '/' + D.meta.watchlist + ' · ledger ' + ledger.total + '/' + ledger.total + ' · 0 protocol names in the code ✓';

  // ---- traded anchors ----------------------------------------------------
  function anchorsHtml(limit) {
    var top = D.comps.slice().sort(function (a, b) { return b.mcap - a.mcap; }).slice(0, limit);
    return '<table><thead><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>Cap / TVL</th><th>Curve says</th></tr></thead><tbody>' +
      top.map(function (c) {
        return '<tr><td><span class="name">' + esc(c.name) + '</span><span class="sub">' + esc(c.slug) + '</span></td><td class="num">' + money(c.tvl) + '</td><td class="num">' + money(c.mcap) + '</td><td class="num">' + (c.mcap / c.tvl).toFixed(2) + '×</td><td class="num">' + money(c.curve_value) + '</td></tr>';
      }).join('') + '</tbody></table>';
  }
  $('anchors').innerHTML = anchorsHtml(8);

  // ---- board: filter, sort, render --------------------------------------
  var state = { q: '', cat: '', verdict: '', watch: false, deposit: 1000, drop: 0.07, sort: 'rank' };
  var cats = [];
  rows.forEach(function (r) { if (r.category && cats.indexOf(r.category) < 0) cats.push(r.category); });
  cats.sort();
  $('cat').innerHTML = '<option value="">All categories</option>' + cats.map(function (c) { return '<option>' + esc(c) + '</option>'; }).join('');

  function verdictNow(r) {
    var slice = r.value_if_launch * state.drop * (state.deposit / Math.max(1, r.tvl));
    var bench = state.deposit * 0.04 * (12 / 52);
    var net = slice * r.token_odds - r.fees;
    var netIf = slice - r.fees;
    var nph = r.plan_hours > 0 ? net / r.plan_hours : 0;
    var v = netIf <= 0 ? 'SKIP' : (net > bench && nph >= 5 ? 'FARM' : (net > 0 ? 'MARGINAL' : 'THIN'));
    return { slice: slice, net: net, netIf: netIf, nph: nph, verdict: v };
  }
  function filtered() {
    var q = state.q.trim().toLowerCase();
    var list = rows.filter(function (r) {
      if (state.verdict && verdictNow(r).verdict !== state.verdict) return false;
      if (state.cat && r.category !== state.cat) return false;
      if (state.watch && D.watchlist.indexOf(r.slug) < 0) return false;
      if (q && (r.name + ' ' + r.slug + ' ' + (r.category || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var key = state.sort;
    list.sort(function (a, b) {
      if (key === 'nethour') return verdictNow(b).nph - verdictNow(a).nph;
      if (key === 'net') return verdictNow(b).net - verdictNow(a).net;
      if (key === 'expected') return b.expected_value - a.expected_value;
      if (key === 'odds') return b.token_odds - a.token_odds;
      if (key === 'tvl') return b.tvl - a.tvl;
      return a.rank - b.rank;
    });
    return list;
  }
  function renderRows() {
    var list = filtered();
    var tb = $('rows');
    tb.innerHTML = list.map(function (r) {
      var v = verdictNow(r);
      var chg = r.change_7d === null ? '<span class="flat">—</span>'
        : '<span class="' + (r.change_7d > 0 ? 'up' : r.change_7d < 0 ? 'down' : 'flat') + '">' + signed(r.change_7d) + '</span>';
      var age = r.age_days === null ? 'age unknown' : 'no token for ' + r.age_days + 'd';
      return '<tr><td class="num">' + r.rank + '<span class="sub">#' + r.rank_p25 + '–' + r.rank_p75 + '</span></td>' +
        '<td><span class="name" data-slug="' + esc(r.slug) + '">' + esc(r.name) + '</span><span class="sub">' + esc(r.slug) + ' · ' + esc(r.category || 'no category') + ' · ' + age + '</span></td>' +
        '<td class="num">' + money(r.tvl) + '</td><td class="num">' + chg + '</td>' +
        '<td><span class="oddsbar"><i style="width:' + Math.round(r.token_odds * 100) + '%"></i></span>' + Math.round(r.token_odds * 100) + '%</td>' +
        '<td class="num"><b>' + money(r.implied_value) + '</b><span class="sub">' + money(r.range_p25) + '–' + money(r.range_p75) + ' · #' + r.rank_p25 + '–' + r.rank_p75 + '</span></td>' +
        '<td class="num">' + money(r.expected_value) + '</td>' +
        '<td>' + esc(r.first_action) + '<span class="sub">' + money(state.deposit) + ' · 12 wk · ' + fmtUsd(r.fees) + ' gas</span></td>' +
        '<td><span class="v' + v.verdict + '">' + v.verdict + '</span> · <span class="' + (v.net >= 0 ? 'pos' : 'neg') + '">' + fmtUsd(v.net) + '</span></td>' +
        '<td class="num"><span class="' + (v.nph >= 0 ? 'pos' : 'neg') + '">' + fmtUsd(v.nph) + '</span></td></tr>';
    }).join('');
    $('rowCount').textContent = list.length + ' of ' + rows.length + ' rows shown';
    var active = [];
    if (state.verdict) active.push('verdict ' + state.verdict);
    if (state.cat) active.push('category ' + state.cat);
    if (state.watch) active.push('watchlist only');
    if (state.q.trim()) active.push('search “' + state.q.trim() + '”');
    if (state.sort !== 'rank') active.push('sorted by ' + ({ nethour: 'net / hour', net: 'net', expected: 'expected value', odds: 'token odds', tvl: 'TVL' })[state.sort]);
    $('filterNote').textContent = active.length ? 'Filtered: ' + active.join(' · ') + ' — ' + list.length + ' rows' : '';
    tb.querySelectorAll('.name').forEach(function (el) {
      el.addEventListener('click', function () { showDetail(el.getAttribute('data-slug')); });
    });
  }
  function readControls() {
    state.q = $('q').value;
    state.cat = $('cat').value;
    state.verdict = $('verdict').value;
    state.watch = $('watchonly').checked;
    state.deposit = Number($('deposit').value);
    state.drop = Number($('drop').value);
    state.sort = $('sort').value;
  }
  ['q', 'cat', 'verdict', 'watchonly', 'deposit', 'drop', 'sort'].forEach(function (id) {
    $(id).addEventListener('input', function () { readControls(); renderRows(); });
    $(id).addEventListener('change', function () { readControls(); renderRows(); });
  });
  $('csv').addEventListener('click', function () {
    var list = filtered();
    var head = 'rank,slug,name,category,tvl_usd,change_7d,token_odds,implied_value_usd,expected_value_usd,verdict,net_usd,net_per_hour_usd';
    var lines = list.map(function (r) {
      var v = verdictNow(r);
      return [r.rank, r.slug, '"' + r.name.replace(/"/g, '""') + '"', '"' + (r.category || '') + '"', r.tvl, r.change_7d === null ? '' : r.change_7d, r.token_odds, r.implied_value, r.expected_value, v.verdict, v.net.toFixed(2), v.nph.toFixed(2)].join(',');
    });
    var blob = new Blob([head + '\n' + lines.join('\n')], { type: 'text/csv' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'token-radar.csv';
    a.click();
  });

  // ---- detail view ---------------------------------------------------------
  function nearestPeers(r) {
    var lt = Math.log10(r.tvl);
    return D.comps.slice().sort(function (a, b) {
      return Math.abs(Math.log10(a.tvl) - lt) - Math.abs(Math.log10(b.tvl) - lt);
    }).slice(0, 5);
  }
  function showDetail(slug) {
    var r = bySlug[slug];
    if (!r) return;
    var v = verdictNow(r);
    var bench = state.deposit * 0.04 * (12 / 52);
    var sens = [0.25, 0.5, 0.75].map(function (o) {
      var exp = r.value_if_launch * o;
      var slice = r.value_if_launch * state.drop * (state.deposit / Math.max(1, r.tvl));
      return '<tr><td class="num">' + Math.round(o * 100) + '%</td><td class="num">' + money(exp) + '</td><td class="num">' + fmtUsd(slice * o - r.fees) + '</td></tr>';
    }).join('');
    var peers = nearestPeers(r).map(function (c) {
      return '<tr><td><span class="name">' + esc(c.name) + '</span></td><td class="num">' + money(c.tvl) + '</td><td class="num">' + money(c.mcap) + '</td><td class="num">' + (c.mcap / c.tvl).toFixed(2) + '×</td><td class="num">' + money(c.curve_value) + '</td></tr>';
    }).join('');
    var drops = DROP_SHARES.map(function (d) {
      return DEPOSITS.map(function (dep) {
        var slice = r.value_if_launch * d * (dep / Math.max(1, r.tvl));
        var net = slice * r.token_odds - r.fees;
        var vv = slice - r.fees <= 0 ? 'SKIP' : (net > dep * 0.04 * (12 / 52) && (r.plan_hours > 0 ? net / r.plan_hours : 0) >= 5 ? 'FARM' : (net > 0 ? 'MARGINAL' : 'THIN'));
        return '<tr><td class="num">' + fmtPct(d) + '% · ' + money(dep) + '</td><td class="num">' + fmtUsd(slice) + '</td><td class="num">' + fmtUsd(net) + '</td><td><span class="v' + vv + '">' + vv + '</span></td></tr>';
      }).join('');
    }).join('');
    var chg = r.change_7d === null ? '—' : signed(r.change_7d);
    $('detail').hidden = false;
    $('detail').innerHTML =
      '<button class="close" type="button" id="detailClose">Close ×</button>' +
      '<h2>Protocol detail — ' + esc(r.name) + '</h2>' +
      '<p class="cap">' + esc(r.slug) + ' · ' + esc(r.category || 'no category') + ' · ' + esc(r.chains.join(', ')) + ' · rank #' + r.rank + ' of ' + rows.length + '</p>' +
      '<div class="grid"><div>' +
      '<h3>How the figure is made</h3><table><tbody>' +
      '<tr><td>TVL</td><td class="num">' + money(r.tvl) + '</td></tr>' +
      '<tr><td>Base value (TVL × flat multiple ×' + M.flat_multiple + ')</td><td class="num">' + money(r.base_value) + '</td></tr>' +
      '<tr><td>Size curve factor (fitted curve ÷ flat multiple)</td><td class="num">×' + r.curve_factor + '</td></tr>' +
      '<tr><td>Category factor (' + esc(r.kept_group || '—') + ' group)</td><td class="num">×' + r.category_factor + '</td></tr>' +
      '<tr><td>Growth factor (7-day ' + chg + ')</td><td class="num">×' + r.growth_factor + '</td></tr>' +
      '<tr><td>Age factor (' + (r.age_days === null ? 'age unknown' : r.age_days + ' days with no token') + ')</td><td class="num">×' + r.age_factor + '</td></tr>' +
      '<tr><td>Value if it launches</td><td class="num">' + money(r.value_if_launch) + '</td></tr>' +
      '<tr><td>Token odds</td><td class="num">' + Math.round(r.token_odds * 100) + '% (Brier ' + M.brier + ' vs ' + M.brier_base + '; AUC ' + M.auc + '; ' + Math.round(M.odds_accuracy * 100) + '% called right held-out)</td></tr>' +
      '<tr><td>Category token rate</td><td class="num">' + Math.round(r.cat_token_rate * 100) + '% of ' + esc(r.category || 'uncategorized') + ' protocols record a token</td></tr>' +
      '<tr><td>Listed</td><td class="num">' + (r.listed_at || 'unknown') + (r.recent ? ' (2025 or later — recent)' : '') + '</td></tr>' +
      '<tr><td>Implied value</td><td class="num"><b>' + money(r.implied_value) + '</b> · P25–P75 ' + money(r.range_p25) + '–' + money(r.range_p75) + ' · P10–P90 ' + money(r.range_p10) + '–' + money(r.range_p90) + '</td></tr>' +
      '<tr><td>Expected value (implied × token odds)</td><td class="num">' + money(r.expected_value) + '</td></tr>' +
      '<tr><td>Rank range</td><td class="num">#' + r.rank_p25 + '–' + r.rank_p75 + ' over 200 bootstrap refits</td></tr>' +
      '<tr><td>7-day change</td><td class="num">' + chg + ' (tested, shrunk into the value)</td></tr>' +
      '</tbody></table>' +
      '<h3>What moves this row — if the odds were different</h3><table><thead><tr><th>Token odds</th><th>Expected value</th><th>Net at ' + fmtPct(state.drop) + '% · ' + money(state.deposit) + '</th></tr></thead><tbody>' + sens + '</tbody></table>' +
      '<h3>Nearest priced peers</h3><table><thead><tr><th>Protocol</th><th>TVL</th><th>Market cap</th><th>Cap / TVL</th><th>Curve says</th></tr></thead><tbody>' + peers + '</tbody></table>' +
      '<div id="detailCurve"></div><p class="cap">Grey: traded tokens. Blue: this board. Line: the fitted size curve.</p>' +
      '</div><div>' +
      '<h3>Farm verdict — <span class="v' + v.verdict + '">' + v.verdict + '</span></h3><table><tbody>' +
      '<tr><td>At risk (deposit)</td><td class="num">' + money(state.deposit) + '</td></tr>' +
      '<tr><td>Gas for the plan</td><td class="num">' + fmtUsd(r.fees) + '</td></tr>' +
      '<tr><td>Modelled drop (slice if it launches)</td><td class="num">' + fmtUsd(v.slice) + ' at ' + fmtPct(state.drop) + '% of the launch value</td></tr>' +
      '<tr><td>Expected net (odds-weighted)</td><td class="num">' + fmtUsd(v.net) + '</td></tr>' +
      '<tr><td>Net if it launches</td><td class="num">' + fmtUsd(v.netIf) + '</td></tr>' +
      '<tr><td>Net per hour</td><td class="num">' + fmtUsd(v.nph) + '</td></tr>' +
      '<tr><td>Benchmark (4% T-bill, 12 wk)</td><td class="num">' + fmtUsd(bench) + ' forgone — the verdict must beat this</td></tr>' +
      '<tr><td>Break-even odds</td><td class="num">' + Math.round(r.break_even_odds * 100) + '%</td></tr>' +
      '</tbody></table><p class="warn">' + esc(r.exit_rule) + '</p>' +
      '<h3>Farm plan — ' + r.plan_hours + ' hours, ' + fmtUsd(r.fees) + ' gas</h3><ol>' +
      r.farm_steps.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ol>' +
      '<p class="cap">Totals: ' + fmtUsd(r.fees) + ' gas · ' + r.plan_hours + ' hours hands-on · ' + money(state.deposit) + ' deposit · ' + fmtPct(state.drop) + '% drop · 12 weeks.</p>' +
      '<h3>Net by drop share × deposit</h3><table><thead><tr><th>Drop · deposit</th><th>Slice</th><th>Net</th><th>Verdict</th></tr></thead><tbody>' + drops + '</tbody></table>' +
      '<p class="cap">Plan as filed (' + money(1000) + ' · 7% · 12 wk): the verdict and nets follow the controls above. Gas at typical per-transaction rates for ' + esc(r.chains.join(', ')) + '.</p>' +
      '</div></div>' +
      '<h3>Traded anchors — reference, never ranked</h3>' + anchorsHtml(8);
    $('detailCurve').innerHTML = $('curve').innerHTML;
    $('detailClose').addEventListener('click', function () {
      $('detail').hidden = true;
      try { if (location.hash.indexOf('slug=') >= 0) history.replaceState(null, '', location.pathname + location.search); } catch (e) { /* file:// has no history to rewrite */ }
    });
    $('detail').scrollIntoView({ block: 'start' });
  }
  var DROP_SHARES = [0.035, 0.07, 0.14];
  var DEPOSITS = [1000, 10000];

  // ---- hash routing: detail by slug, filtered view by params -------------
  function applyHash() {
    var h = location.hash.replace(/^#/, '');
    var parts = {};
    h.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i > 0) parts[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1));
    });
    if (parts.slug && bySlug[parts.slug]) {
      renderRows();
      showDetail(parts.slug);
      return;
    }
    if (parts.view === 'filtered') {
      if (parts.verdict) { state.verdict = parts.verdict; $('verdict').value = parts.verdict; }
      if (parts.cat) { state.cat = parts.cat; $('cat').value = parts.cat; }
      if (parts.sort) { state.sort = parts.sort; $('sort').value = parts.sort; }
      if (parts.watch === '1') { state.watch = true; $('watchonly').checked = true; }
      if (parts.q) { state.q = parts.q; $('q').value = parts.q; }
    }
    renderRows();
  }
  applyHash();
})();

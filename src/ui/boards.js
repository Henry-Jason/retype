// The boards page: the all-time PP board, today's dailies, a board for each kind of galley, online
// duos and countries. Any player board can be narrowed to one country. Public, so guests can look too.
import { esc } from "./util.js";
import { PP_RULES } from "../core/pp.js";
import { MODE_BOARDS, DUO_BOARDS, modeBoardLabel, duoBoardLabel, COUNTRIES, flag, NATION_TOP } from "../core/boards.js";

const fmtPp = (x) => Math.round(x).toLocaleString("en-IE");
export const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
const SHOW = 50;

/** "Ireland", from "IE", in the reader's language. */
let regionNames = null;
export function countryName(cc) {
  try { regionNames ||= new Intl.DisplayNames(undefined, { type: "region" }); return regionNames.of(cc) || cc; } catch { return cc; }
}
/** Every country, by name, for a select. */
export const countryOptions = () => COUNTRIES.map((cc) => [cc, countryName(cc)]).sort((a, b) => a[1].localeCompare(b[1]));
const who = (r) => `${r.country ? `<span class="flag" title="${esc(countryName(r.country))}">${flag(r.country)}</span> ` : ""}${esc(r.name)}`;
const today = () => { const d = new Date(), p = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; };

const survKey = (k) => k.startsWith("surv");
const BOARDS = {
  pp: {
    tab: "PP", name: () => "pp", order: () => "pp", countries: true,
    about: () => `Everyone's total PP: their best galley, plus 95% of the second, 90% of the third and so on, down their top ${PP_RULES.top}. Every galley is re-scored from its keystrokes on the server before it counts.`,
    empty: "Nobody's on the PP board yet.",
    head: () => `<th class="num">#</th><th>Name</th><th class="num">PP</th><th class="num">Best galley</th><th class="num">Galleys</th>`,
    row: (r) => `<td>${who(r)}</td><td class="num">${fmtPp(r.pp)}</td><td class="num">${r.best.toFixed(1)}</td><td class="num">${r.count}</td>`
  },
  daily: {
    tab: "Today's daily", name: () => `daily-${today()}`, order: () => "score", countries: true,
    about: () => "Today's 40 words from the top 1,000, the same for everyone. Each player's first attempt of the day counts, re-scored from its keystrokes on the server.",
    empty: "Nobody's on today's board yet. Be first.",
    head: () => `<th class="num">#</th><th>Name</th><th class="num">Score</th><th class="num">WPM</th><th class="num">Accuracy</th><th></th>`,
    row: (r) => `<td>${who(r)}</td><td class="num">${r.score.toFixed(1)}</td><td class="num">${Math.round(r.wpm)}</td><td class="num">${r.acc.toFixed(1)}%</td><td>${r.clean ? "perfect" : ""}</td>`
  },
  dsurv: {
    tab: "Daily survival", name: () => `dsurv-${today()}`, order: () => "rank", countries: true,
    about: () => "Today's survival run, the same words for everyone: 3 lives, a 30 wpm floor, no regen. Furthest run wins, then score. Each player's first attempt of the day counts, and every life is re-checked from the keystrokes.",
    empty: "Nobody's survived today yet. Be first.",
    head: () => `<th class="num">#</th><th>Name</th><th class="num">Words</th><th class="num">WPM</th><th class="num">Accuracy</th>`,
    row: (r) => `<td>${who(r)}</td><td class="num">${r.words}</td><td class="num">${Math.round(r.wpm)}</td><td class="num">${r.acc.toFixed(1)}%</td>`
  },
  mode: {
    tab: "Modes", name: (k) => `mode-${k}`, order: (k) => (survKey(k) ? "rank" : "score"), countries: true, keyed: "modeKey",
    about: (k) => `Everyone's best ${modeBoardLabel(k)} galley. Ordinary galleys only, at these lengths, with no sudden death and no modifiers that change the typing; the server checks the words are the ones the galley's seed deals, then re-scores every key.`,
    empty: "Nobody's on this board yet. Type one and you're first.",
    head: (k) => survKey(k) ? BOARDS.dsurv.head() : `<th class="num">#</th><th>Name</th><th class="num">Score</th><th class="num">WPM</th><th class="num">Accuracy</th><th></th>`,
    row: (r) => (r.rank != null ? BOARDS.dsurv.row(r) : BOARDS.daily.row(r))
  },
  duo: {
    tab: "Duos", name: (k) => `duo-${k}`, order: () => "score", countries: false, keyed: "duoKey",
    about: (k) => `Online duos, ${duoBoardLabel(k)}: each pair's best race. Both players' copies of the galley are re-checked from their keystrokes and have to agree; a sync pair scores as its worse half. Races in a friend room with duos on count, once you've both finished.`,
    empty: "No pairs on this board yet. Make a room, turn duos on, and race.",
    head: () => `<th class="num">#</th><th>Pair</th><th class="num">Score</th><th class="num">WPM</th><th class="num">Accuracy</th>`,
    row: (r) => `<td>${(r.names || []).map(esc).join(" &amp; ")}</td><td class="num">${r.score.toFixed(1)}</td><td class="num">${Math.round(r.wpm)}</td><td class="num">${r.acc.toFixed(1)}%</td>`
  },
  nations: {
    tab: "Countries", name: () => "nations", order: () => "pp", countries: false,
    about: () => `Each country's top ${NATION_TOP} players on the PP board, added up. Pick your country on the Stats page to count for it.`,
    empty: "No countries yet: nobody on the PP board has picked one.",
    head: () => `<th class="num">#</th><th>Country</th><th class="num">PP</th><th class="num">Players</th><th>Best</th>`,
    row: (r) => `<td><span class="flag">${flag(r.cc)}</span> ${esc(countryName(r.cc))}</td><td class="num">${fmtPp(r.pp)}</td><td class="num">${r.players}</td><td>${r.best ? `${esc(r.best.name)} <small>${fmtPp(r.best.pp)}</small>` : ""}</td>`
  }
};

// the last choices, kept between visits
const prefs = () => { try { return JSON.parse(localStorage.getItem("retype-boards") || "{}"); } catch { return {}; } };
const keep = (p) => { try { localStorage.setItem("retype-boards", JSON.stringify(p)); } catch { /* fine */ } };

/**
 * handlers: { onBack, onDaily, onDailySurv, onSignIn, signedIn, me, myCountry,
 *             load(name, { n, order, country }) -> rows, place(name, order, country) -> { place, of, entry } | null }
 *   (load null when offline)
 */
export function renderBoards(view, handlers) {
  const p = { which: "pp", country: "", modeKind: "time", modeLen: 60, list: "200", punct: false, survLives: 3, survFloor: 30, duoRule: "time10", duoMode: "time", duoLen: 30, duoList: "200", ...prefs() };
  if (!(p.which in BOARDS)) p.which = "pp";
  view.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap">
      <h1>The boards</h1>
      <button type="button" class="go" id="boardsBack">Back to typing <kbd>esc</kbd></button>
    </div>
    <p class="lede">How you compare. Nothing gets on a board without the server re-checking it from the keystrokes, so every entry was typed by hand.</p>
    <div class="scard wide boardpage">
      <div class="boardhead"><div class="seg" role="tablist">${Object.entries(BOARDS).map(([k, b]) => `<button type="button" role="tab" data-board="${k}">${b.tab}</button>`).join("")}</div>
        <div class="sactions" style="margin:0">${handlers.signedIn ? "" : `<button type="button" class="go primary" id="boardsIn">Sign in to join</button>`}<button type="button" class="go" id="boardsDaily">Type today's daily</button><button type="button" class="go" id="boardsDsurv">Today's survival run</button></div></div>
      <div class="boardpick" id="boardPick"></div>
      <div class="sub" id="boardAbout"></div>
      <div id="boardBox" class="sub">Loading…</div>
    </div>`;
  view.querySelector("#boardsBack").onclick = handlers.onBack;
  view.querySelector("#boardsDaily").onclick = handlers.onDaily;
  view.querySelector("#boardsDsurv").onclick = handlers.onDailySurv;
  view.querySelector("#boardsIn")?.addEventListener("click", handlers.onSignIn);
  const box = view.querySelector("#boardBox"), about = view.querySelector("#boardAbout"), pick = view.querySelector("#boardPick"), tabs = [...view.querySelectorAll("[data-board]")];

  const modeKey = () => p.modeKind === "survival" ? `surv${p.survLives}-f${p.survFloor}${p.punct ? "-p" : ""}` : `${p.modeKind}${p.modeLen}-${p.list}${p.punct ? "-p" : ""}`;
  const duoKey = () => `${p.duoRule}-${p.duoMode}${p.duoLen}-${p.duoList}`;
  const keyFor = (B) => (B.keyed === "modeKey" ? modeKey() : B.keyed === "duoKey" ? duoKey() : null);
  const sel = (k, opts, cur, label) => `<select class="cfgsel boardsel" data-p="${k}" aria-label="${label}">${opts.map(([v, l]) => `<option value="${v}"${String(v) === String(cur) ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const lists = [["200", "Top 200"], ["1k", "Top 1,000"], ["5k", "Top 5,000"], ["10k", "Top 10,000"]];

  function drawPick() {
    const B = BOARDS[p.which], bits = [];
    if (p.which === "mode") {
      bits.push(sel("modeKind", [["time", "Time"], ["words", "Words"], ["survival", "Survival"]], p.modeKind, "Kind of galley"));
      if (p.modeKind === "survival") {
        bits.push(sel("survLives", MODE_BOARDS.lives.map((n) => [n, n === 1 ? "1 life" : `${n} lives`]), p.survLives, "Lives"));
        bits.push(sel("survFloor", MODE_BOARDS.floors.map((n) => [n, n ? `${n} wpm floor` : "No floor"]), p.survFloor, "Speed floor"));
      } else {
        const lens = MODE_BOARDS[p.modeKind];
        if (!lens.includes(p.modeLen)) p.modeLen = lens[1] ?? lens[0];
        bits.push(sel("modeLen", lens.map((n) => [n, p.modeKind === "time" ? `${n} seconds` : `${n} words`]), p.modeLen, "Length"));
        bits.push(sel("list", lists, p.list, "Word list"));
      }
      bits.push(sel("punct", [[false, "No punctuation"], [true, "Punctuation"]], p.punct, "Punctuation"));
    } else if (p.which === "duo") {
      bits.push(sel("duoRule", [["time5", "Relay, every 5s"], ["time10", "Relay, every 10s"], ["time15", "Relay, every 15s"], ["words5", "Word relay, every 5"], ["words10", "Word relay, every 10"], ["words15", "Word relay, every 15"], ["tag", "Tag out"], ["sync", "Sync"]], p.duoRule, "Rule"));
      bits.push(sel("duoMode", [["time", "Time"], ["words", "Words"]], p.duoMode, "Kind of galley"));
      const lens = DUO_BOARDS[p.duoMode];
      if (!lens.includes(p.duoLen)) p.duoLen = p.duoMode === "time" ? 30 : 25;
      bits.push(sel("duoLen", lens.map((n) => [n, p.duoMode === "time" ? `${n} seconds` : `${n} words`]), p.duoLen, "Length"));
      bits.push(sel("duoList", lists, p.duoList, "Word list"));
    }
    if (B.countries) {
      const mine = handlers.myCountry;
      bits.push(`<span class="boardsep"></span>` + sel("country", [["", "🌍 Everywhere"], ...(mine ? [[mine, `${flag(mine)} ${countryName(mine)} (yours)`]] : []), ...countryOptions().filter(([cc]) => cc !== mine).map(([cc, n]) => [cc, `${flag(cc)} ${n}`])], p.country, "Country"));
    }
    pick.innerHTML = bits.join("");
    pick.hidden = !bits.length;
    pick.querySelectorAll("[data-p]").forEach((s) => s.onchange = () => {
      const k = s.dataset.p, v = s.value;
      p[k] = k === "punct" ? v === "true" : /^(modeLen|survLives|survFloor|duoLen)$/.test(k) ? Number(v) : v;
      keep(p); show(p.which);
    });
  }
  function show(which) {
    p.which = which; keep(p);
    box.dataset.which = which;
    for (const t of tabs) t.setAttribute("aria-selected", String(t.dataset.board === which));
    drawPick();
    const B = BOARDS[which], key = keyFor(B);
    about.textContent = B.about(key);
    fill(box, handlers, B, key, B.countries ? p.country : "");
  }
  for (const t of tabs) t.onclick = () => show(t.dataset.board);
  show(p.which);
}

async function fill(box, handlers, B, key, country) {
  if (!handlers.load) { box.textContent = "The boards need an internet connection to load."; return; }
  const name = B.name(key), order = B.order(key), tag = `${name}|${country}`;
  box.dataset.tag = tag;
  box.innerHTML = `<div class="sub">Loading…</div>`;
  const me = handlers.me, mine = (r) => (me && (r.uid === me || r.uids?.includes(me))) || (!!handlers.myCountry && r.cc === handlers.myCountry);
  try {
    const rows = await handlers.load(name, { n: SHOW, order, country });
    if (!box.isConnected || box.dataset.tag !== tag) return;
    box.innerHTML = rows.length
      ? `<div class="tblwrap"><table class="tbl board"><thead><tr>${B.head(key)}</tr></thead><tbody>${rows.map((r, i) => `<tr class="${mine(r) ? "me" : ""}"><td class="num">${i + 1}</td>${B.row(r)}</tr>`).join("")}</tbody></table></div>`
      : `<div class="sub">${country ? `Nobody from ${esc(countryName(country))} on this board yet.` : B.empty}</div>`;
    // signed in but further down than the table shows: say where
    if (me && rows.length >= SHOW && !rows.some(mine) && handlers.place && !B.keyed?.startsWith("duo") && name !== "nations") {
      const pl = await handlers.place(name, order, country);
      if (pl && box.isConnected && box.dataset.tag === tag) {
        box.insertAdjacentHTML("beforeend", `<div class="tblwrap"><table class="tbl board"><tbody><tr class="me"><td class="num">${pl.place}</td>${B.row(pl.entry)}</tr></tbody></table></div>`);
      }
    }
  } catch (e) {
    console.warn("Board didn't load", e);
    if (box.isConnected) box.textContent = "Couldn't load the board right now.";
  }
}

/** One line for the Stats page: where you stand on the PP board. */
export async function placeLine(el, handlers) {
  if (!el) return;
  if (!handlers.place) { el.innerHTML = `<a href="#boards">See the boards →</a>`; return; }
  try {
    const p = await handlers.place("pp", "pp", "");
    if (!el.isConnected) return;
    el.innerHTML = p ? `<a href="#boards">${ordinal(p.place)} of ${p.of} on the PP board →</a>` : `<a href="#boards">See the boards →</a>`;
  } catch {
    if (el.isConnected) el.innerHTML = `<a href="#boards">See the boards →</a>`;
  }
}

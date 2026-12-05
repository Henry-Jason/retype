// The typing desk: header, galley/page/script rendering, the keyboard, the till roll, and the
// finish screen. Scoring, storage and progress live in src/core and src/storage.
import { mulberry32, randomSeed } from "../core/rng.js";
import { genWords, shuffleSpread, pairDrill, LISTS } from "../core/words.js";
import { analyse, describe } from "../core/analysis.js";
import { chartData } from "../core/chart-data.js";
import { SNIPPETS, scriptLines } from "../core/code.js";
import { buildResult, MAX_GALLEY_WORDS } from "../core/result.js";
import { MARATHON, distanceById, distanceByChars, fmtKm, fmtTime, toTheLine, markerAt, splitsFrom, paceShape, packSplits } from "../core/marathon.js";
import { streak, dayKey, score, modeKey, paceVsBest, drillPool, DRILL_FOCUS } from "../core/progress.js";
import { rankFrom, grade } from "../core/pp.js";
import { encodeChallenge, decodeChallenge, dailySeed, compare, DAILY } from "../core/challenge.js";
import { record, emptyState, loadProgress } from "../storage/progress-service.js";
import { syncAccount, pushGalley, forgetAccount, clearAccount, ensureProfile, ensurePpBoard } from "../storage/account-sync.js";
import { DEFAULTS, PRESETS, LIMITS, SLIDE, FS, FONTS, SETTINGS, saveSettings } from "./settings.js";
import { CHANGELOG, VERSION, unseen } from "../data/changelog.js";
import { playKey, playErr, playBell, playThunk, playTick, setSoft } from "./sound.js";
import { modeBoardKey, modeBoardLabel } from "../core/boards.js";
import { RELAY, turnOf, turnLeft, handOf, relaySummary, whoString, mayType, pairUp, seatOf, teamStandings } from "../core/relay.js";
import { MODS, GROUPS, COMBOS, DEADLINE, LOCKOUT, cleanMods, toggleMod, modsFor, textMod, comboOf, inkFor, deadlineMs, modWords, modBonus } from "../core/mods.js";
import { renderChart, drawChart } from "./chart.js";
import { drawCard, downloadCard, drawRankCard } from "./share.js";
import { renderStats, bestLabel } from "./stats.js";
import { renderBoards, ordinal, countryName } from "./boards.js";
import { levelFrom } from "../core/levels.js";
import { UNLOCKS, isUnlocked, needs, chosen, newlyUnlocked } from "../core/unlocks.js";
import { headline, featById } from "../core/feats.js";
import { cleanName, fromCloud, defaultName } from "../core/sync.js";
import { ROOM, QUICK, readCode, newCode, roomSettings, raceOpts, settingsLabel, nextHost, runReport, roundOver, standings as soloStandings, playerList, pickOpenRoom, lobbyEntry, ordinal as placeName } from "../core/room.js";
import { renderRoom, standingsTable, lanesHtml } from "./race.js";
import { GHOSTS, raceGhosts, withGhosts, ghostTrack } from "../core/racers.js";
import { SLIPS, classify, slipProfile, slipDrill } from "../core/slips.js";
import { rhythmScore, liveTimes, packedTimes, beatMs } from "../core/rhythm.js";
import { SPRINT, stretchOf, sprintWords, splitStretches } from "../core/sprint.js";
import { LADDER, newLadder, nextRound, mark as ladderMark, ladderDone } from "../core/ladder.js";
import { coachNote } from "../core/coach.js";
import { ROWS as CASE_ROWS, rowsDone, rarity } from "../core/typecase.js";
import { recordRace } from "../core/races.js";
import { addFeats } from "../core/feats.js";
import { pushExtras } from "../storage/account-sync.js";
import { renderAnnual } from "./annual.js";
import { annualYear, annualSeason } from "../core/annual.js";
import { ghostTimeline, charsAt, place, leadSecs, fmtLead, wordStarts } from "../core/ghost.js";
import { $, esc, pad, stampDate, uuid } from "./util.js";
import { pickQuote, words as quoteWords, LENGTHS as QUOTE_LENGTHS, addQuotes } from "../core/quotes.js";
import { loadQuotes, saveQuotes, loadCommunity, saveCommunity, slim, STALE, loadFavs, saveFavs, loadDeleted, saveDeleted, forgetSaved } from "../storage/quote-store.js";
import { REPORT_REASONS, isFav, favKey } from "../core/quotes.js";
import { mergeSaved, recordChange, setFav, favKeys, sameSaved, checkSize, emptySaved } from "../core/quote-sync.js";
import { renderQuotes } from "./quotes.js";
import { renderEdition } from "./edition.js";
import { buildEdition, weekStart, weekKey } from "../core/edition.js";
import { SURVIVAL, nextBatch, DAILY_SURV, dailySurvSeed, regionStart, rollingWpm, loseLife, costsLife, afterCleanWord, survivalOpts, survivalLabel } from "../core/survival.js";

export function startApp({ cfg, store, progress, accountsEnabled = false, cloudReady = Promise.resolve(null) }) {
  const stage = $("#stage"), track = $("#track"), tape = $(".tape"), pencil = $("#pencil"), input = $("#hidden"), tag = $("#tag");
  const during = $("#during"), after = $("#after"), receipt = $("#receipt"), corrList = $("#corr");
  const typingView = $("#typingView"), statsView = $("#statsView"), doneBand = $("#done");
  const liveWpm = $("#liveWpm"), liveAcc = $("#liveAcc"), liveStreak = $("#liveStreak"), liveProg = $("#liveProg"), progLabel = $("#progLabel");

  let state = progress;
  // accounts: cloud is the Firebase layer once loaded; user is who's signed in
  let cloud = null, user = null, sync = "idle", syncError = "", boardName = "", myCountry = "";
  let test, wordEls, cache, center, rows, ticker, idleTimer, editing = null, lastChart = null;
  const galleyNo = () => pad(state.totals.galleys + 1, 4);
  let notice = "";
  let myQuotes = loadQuotes();
  // everyone's quotes (cached), what you've sent in, and whether you review them
  let community = loadCommunity(), shared = new Map(), admin = false, queueCount = 0, favs = loadFavs(), deleted = loadDeleted();
  const pools = () => ({ mine: myQuotes, community: community.list, favs: new Set(favKeys(favs)) });

  /* ---------- your quotes and favourites, synced to the account ---------- */
  let savedTimer = null, savedBusy = false, savedAgain = false, savedError = "";
  const localSaved = () => ({ quotes: myQuotes, deleted, favs });
  function keepSaved(rec) {
    myQuotes = rec.quotes; deleted = rec.deleted; favs = rec.favs;
    saveQuotes(myQuotes); saveDeleted(deleted); saveFavs(favs);
  }
  /** Change your quote list (add, edit, delete): stamps the change and sends it to the account soon. */
  function setMine(list) {
    keepSaved(recordChange(localSaved(), list));
    scheduleSavedSync();
    return true;
  }
  function scheduleSavedSync() {
    if (!user) return;
    clearTimeout(savedTimer);
    savedTimer = setTimeout(() => syncSaved().catch(() => {}), 1200);
  }
  /** Merge this browser's quotes and favourites with the account's, both ways. */
  async function syncSaved() {
    const c = cloud, uid = user?.uid;
    if (!c?.foldSaved || !uid) return;
    if (savedBusy) { savedAgain = true; return; }
    savedBusy = true;
    try {
      const sent = localSaved();
      let tooBig = null;
      const merged = await c.foldSaved(uid, (remote) => {
        const m = mergeSaved(sent, remote || emptySaved());
        tooBig = checkSize(m);
        if (tooBig) throw new Error(tooBig);
        return m;
      });
      if (user?.uid !== uid) return; // signed out meanwhile
      // anything changed here while that was in flight is merged on top, and goes next time
      const now = mergeSaved(localSaved(), merged);
      keepSaved(now);
      if (!sameSaved(now, merged)) savedAgain = true;
      savedError = "";
    } catch (e) {
      savedError = e?.message || "couldn't sync your quotes";
      console.warn("Quote sync failed", e);
    } finally {
      savedBusy = false;
      if (savedAgain) { savedAgain = false; scheduleSavedSync(); }
    }
  }
  const HEART = (on) => `<svg viewBox="0 0 24 24" width="14" height="14" fill="${on ? "currentColor" : "none"}" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.8 4.5c2.1 0 3.6 1.1 5.2 3 1.6-1.9 3.1-3 5.2-3 3.8 0 5.9 3.9 4.4 7.3C19.5 16.4 12 21 12 21z"/></svg>`;
  /** Heart or un-heart a quote; returns whether it's now a favourite. */
  function favourite(q) {
    favs = setFav(favs, favKey(q), !isFav(pools(), q)); saveFavs(favs); scheduleSavedSync();
    const on = isFav(pools(), q);
    toast(on ? "Added to your favourites." : "Removed from your favourites.");
    return on;
  }
  const heartBtn = (q, id) => { const on = isFav(pools(), q); return `<button type="button" class="heart${on ? " on" : ""}" id="${id}" aria-pressed="${on}" title="${on ? "Remove from favourites" : "Add to favourites"}">${HEART(on)}${on ? "Favourited" : "Favourite"}</button>`; };
  async function refreshQuotes() {
    const c = cloud || (await cloudReady);
    if (!c?.approvedQuotes) return;
    const [live, mineSent] = await Promise.all([c.approvedQuotes(), user ? c.myShared(user.uid) : null]);
    community = { at: Date.now(), list: slim(live) };
    saveCommunity(community.list, community.at);
    if (mineSent) shared = new Map(mineSent.map((d) => [d.id, d]));
  }
  async function refreshQueueCount() {
    if (!admin || !cloud?.quoteQueue) { queueCount = 0; return renderNavs(); }
    try { queueCount = (await cloud.quoteQueue()).length; } catch { queueCount = 0; }
    renderNavs();
  }
  const ICON_QUOTE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11h5v6H4v-6c0-3 1.5-5 4-6M14 11h5v6h-5v-6c0-3 1.5-5 4-6"/></svg>`;
  // a random quote from whatever the quote settings allow, never the one just typed
  function quoteSource(lastId = null) {
    const { quote, widened } = pickQuote(pools(), { from: cfg.quoteFrom, len: cfg.quoteLen, source: cfg.quoteSource, clean: cfg.quoteClean, favs: cfg.quoteFavs }, mulberry32(randomSeed()), lastId);
    if (widened) notice = cfg.quoteFavs && !favs.length ? "No favourites yet: heart a quote to add it" : "Nothing matched your quote settings, so here's one from further afield";
    return { kind: "quote", quote };
  }
  const dayLabel = (day) => { const [y, m, d] = day.split("-").map(Number); return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: "numeric", month: "short" }); };
  const o2label = (o) => [o.mode === "time" ? `${o.length} seconds` : `${o.length} words`, (LISTS[o.list]?.label || o.list).toLowerCase(), o.punct ? "punctuation" : "", o.nums ? "numbers" : "", o.sudden ? "sudden death" : ""].filter(Boolean).join(" · ");

  /* ---------- display ---------- */
  function applyDisplay() {
    const root = document.documentElement;
    root.style.setProperty("--lines", cfg.lines);
    root.style.setProperty("--type", FONTS[cfg.font]);
    root.style.setProperty("--slide", SLIDE[cfg.slide] + "ms");
    if (cfg.theme === "system") delete root.dataset.rtTheme; else root.dataset.rtTheme = cfg.theme;
    // the desk: pencil colour, till-roll paper and stamp ink, if they're unlocked
    const have = deskHave(), dark = cfg.theme === "dark" || (cfg.theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    const pen = chosen("pencil", cfg.pencil, have), ink = chosen("ink", cfg.ink, have);
    if (pen.id === "red") root.style.removeProperty("--pencil"); else root.style.setProperty("--pencil", dark ? pen.dark : pen.color);
    if (ink.color) root.style.setProperty("--stamp", dark ? ink.dark : ink.color); else root.style.removeProperty("--stamp");
    root.dataset.paper = chosen("paper", cfg.paper, have).id;
    const b = document.body.classList;
    b.toggle("hide-live", !cfg.live); b.toggle("hide-margin", !cfg.margin); b.toggle("hide-roll", !cfg.roll); b.toggle("hide-pace", !cfg.paceLine); b.toggle("focus", cfg.focus);
    if (!cfg.focus) b.remove("typing-now");
  }
  const fmtPp = (x) => Math.round(x).toLocaleString("en-IE");
  /* ---------- the weekly edition ---------- */
  // Last week's front page is "new" until you've read it, if you typed anything last week.
  let editionNew = false;
  const lastWeekKey = () => weekKey(weekStart(weekStart(Date.now()) - 86400000));
  async function checkEdition() {
    let seen = null;
    try { seen = localStorage.getItem("retype-edition-seen"); } catch { /* fine */ }
    if (seen === lastWeekKey()) { editionNew = false; return; }
    const results = await store.all();
    const e = buildEdition(results, weekStart(weekStart(Date.now()) - 86400000), {});
    editionNew = !e.quiet;
    if (editionNew) { renderNavs(); toast("A new edition of The Corratype Weekly is out. It's under Stats."); }
  }
  async function showEdition() {
    const results = await store.all();
    const first = results.reduce((m, r) => Math.min(m, r.at), Infinity);
    renderEdition(statsView, {
      results, feats: state.feats || {}, first: Number.isFinite(first) ? first : null,
      name: boardName || (user?.name || "").split(" ")[0] || "Local typist",
      onBack: () => { location.hash = ""; },
      onPractise: (w) => { location.hash = ""; newTest({ kind: "practice", words: shuffleSpread([w, w, w, w, w, w, w, w], mulberry32(randomSeed())), label: `Practice · word of the week: ${w}` }); }
    });
    try { localStorage.setItem("retype-edition-seen", lastWeekKey()); } catch { /* fine */ }
    if (editionNew) { editionNew = false; renderNavs(); }
  }
  // The Annual: news in December and January (a badge on Stats until it's read), there all year
  let annualNew = false;
  try { annualNew = annualSeason() && localStorage.getItem("retype-annual-seen") !== String(annualYear()); } catch { /* fine */ }
  async function showAnnual(year) {
    const results = await store.all();
    renderAnnual(statsView, {
      results, year, races: state.races, feats: state.feats || {}, rank: rankFrom(state.top || []),
      name: boardName || (user?.name || "").split(" ")[0] || "Local typist",
      onBack: () => { location.hash = ""; },
      onYear: (y) => showAnnual(y),
      onPractise: (w) => { location.hash = ""; newTest({ kind: "practice", words: shuffleSpread([w, w, w, w, w, w, w, w], mulberry32(randomSeed())), label: `Practice · word of the year: ${w}` }); }
    });
    if (year === annualYear() && annualNew) { annualNew = false; try { localStorage.setItem("retype-annual-seen", String(year)); } catch { /* fine */ } renderNavs(); }
  }
  const deskHave = () => ({ level: levelFrom(state.xp).level, feats: state.feats || {}, rows: rowsDone(state.typecase || {}) });
  const rowLabel = (id) => CASE_ROWS.find((r) => r.id === id)?.label || id;
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => applyDisplay());
  function updateStanding() {
    applyDisplay();
    const rk = rankFrom(state.top), st = streak(state.days, dayKey(Date.now()));
    const bits = [];
    if (state.totals.galleys || state.xp) bits.push(`<b class="lv" title="${levelFrom(state.xp).into} / ${levelFrom(state.xp).need} XP to the next level">Lv ${levelFrom(state.xp).level}</b>`);
    if (rk.rank) bits.push(`<b>${esc(rk.rank.name)}</b>`, `${Math.round(rk.pp).toLocaleString("en-IE")} pp`);
    else if (state.totals.galleys) bits.push("unranked");
    if (st.count) bits.push(`${st.count}-day streak`);
    $("#standing").innerHTML = bits.length ? bits.join('<span class="sep">·</span>') : user ? "" : "guest";
    renderNavs();
  }
  // one toast at a time; kind "pb" or "lv" colours it
  const toastQueue = [];
  function toast(msg, kind = "") {
    toastQueue.push({ msg, kind });
    if (!toast.busy) nextToast();
  }
  function nextToast() {
    const t = $("#toast"), n = toastQueue.shift();
    if (!n) { toast.busy = false; return; }
    toast.busy = true;
    t.textContent = n.msg; t.className = "toast" + (n.kind ? " " + n.kind : ""); t.hidden = false;
    setTimeout(() => { t.hidden = true; setTimeout(nextToast, 250); }, n.kind ? 3600 : 4200);
  }

  /* ---------- header ---------- */
  const ICON_GEAR = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;
  const ICON_FLAG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h11l-2 4 2 4H5"/></svg>`;
  const ICON_PODIUM = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 21V8h6v13M3 21v-8h6M15 21v-5h6v5M2 21h20M12 2.5l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2L9.1 4.6l2-.3z"/></svg>`;
  const ICON_CHART = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>`;
  // The bar above the paper: what to type (one switch), then only that kind's options.
  const AHEAD = 200; // words laid out ahead of the caret in a long galley
  let todayOpen = false, modsOpen = false, welcomeOff = null, closeCeremony = null;
  function currentTab() {
    if (!test || test.race) return null;
    const k = test.source.kind;
    if (test.code) return "code";
    if (k === "quote") return "quote";
    if (k === "daily" || k === "dsurv") return "today";
    if (k === "drill") return "drill";
    if (k === "duo") return "duo";
    if (k === "normal" && test.survival) return "survival";
    if (k === "normal") return cfg.mode === "flow" ? "time" : cfg.mode === "marathon" ? "words" : cfg.mode;
    return null; // practice, challenge: the tag says what it is
  }
  function renderConfig() {
    const box = $("#config"); box.replaceChildren();
    const sep = () => { const d = document.createElement("span"); d.className = "div"; box.appendChild(d); };
    // on Stats, Quotes and the other pages, picking anything here takes you straight back to typing
    const leavePage = () => { if (!statsView.hidden && location.hash) location.hash = ""; };
    const btn = (label, pressed, onclick, { stay = false } = {}) => {
      const b = document.createElement("button"); b.type = "button"; b.textContent = label;
      b.setAttribute("aria-pressed", String(pressed)); b.onclick = (e) => { if (!stay) leavePage(); onclick(e); }; return b;
    };
    const group = (cls = "grp") => { const g = document.createElement("div"); g.className = cls; box.appendChild(g); return g; };
    const fresh = () => newTest(tab === "duo" ? duoSource() : { kind: "normal" });
    const set = (ch) => { Object.assign(cfg, ch); saveSettings(cfg); fresh(); };
    const tab = currentTab();

    // the switch
    const modes = group("modes"); modes.setAttribute("role", "group"); modes.setAttribute("aria-label", "What to type");
    const tabBtn = (key, label, go) => { const b = btn(label, tab === key, () => { todayOpen = false; go(); }); modes.appendChild(b); return b; };
    // the switch always leaves duos for an ordinary galley (set() would keep you in the tab you're in)
    const go = (ch) => { Object.assign(cfg, ch); saveSettings(cfg); newTest({ kind: "normal" }); };
    tabBtn("words", "Words", () => go({ mode: "words" }));
    tabBtn("time", "Time", () => go({ mode: cfg.mode === "flow" ? "flow" : "time" }));
    tabBtn("quote", "Quote", () => newTest(quoteSource(test?.quote?.id)));
    tabBtn("survival", "Survival", () => go({ mode: "survival" }));
    tabBtn("code", "Code", () => newTest({ kind: "code", idx: test && test.code ? test.source.idx : 0 }));
    tabBtn("drill", "Drills", () => newTest({ kind: "drill" })).title = "Your slow and mistyped words, turning up more often";
    tabBtn("duo", "Duos", () => newTest(duoSource())).title = "Two of you, one keyboard, one galley: take turns";
    const today = btn("Today ▾", tab === "today", () => { todayOpen = !todayOpen; renderConfig(); }, { stay: true });
    today.setAttribute("aria-expanded", String(todayOpen));
    const wrap = document.createElement("div"); wrap.className = "todaywrap"; wrap.appendChild(today); modes.appendChild(wrap);
    if (todayOpen) {
      const m = document.createElement("div"); m.className = "todaymenu"; m.setAttribute("role", "menu");
      const item = (label, sub, go) => { const b = document.createElement("button"); b.type = "button"; b.setAttribute("role", "menuitem"); b.innerHTML = `${label}<small>${sub}</small>`; b.onclick = () => { todayOpen = false; leavePage(); go(); }; m.appendChild(b); };
      item("Daily galley", "40 words, the same for everyone", () => newTest(dailySource()));
      item("Daily survival", "3 lives, 30 wpm floor, one run that counts", () => newTest(dailySurvSource()));
      wrap.appendChild(m);
    }

    // a length: presets, then a custom number
    const lengths = (mode, extra) => {
      const g = group();
      const active = tab === mode && cfg.mode !== "flow" && cfg.mode !== "marathon";
      for (const v of PRESETS[mode]) g.appendChild(btn(v, active && cfg[mode] === v, () => applyConfig(mode, v)));
      const isCustom = !PRESETS[mode].includes(cfg[mode]);
      if (editing === mode) {
        const inp = document.createElement("input"); inp.type = "number"; inp.id = "custom-" + mode;
        inp.min = LIMITS[mode][0]; inp.max = LIMITS[mode][1]; inp.value = cfg[mode];
        inp.setAttribute("aria-label", `Custom ${mode === "words" ? "word count" : "seconds"}`);
        let done = false;
        const commit = (ok) => {
          if (done) return; done = true; editing = null;
          const v = Math.round(+inp.value);
          if (ok && v >= LIMITS[mode][0] && v <= LIMITS[mode][1]) { leavePage(); applyConfig(mode, v); } else { renderConfig(); focusInput(); }
        };
        inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); commit(true); } else if (e.key === "Escape") { e.preventDefault(); commit(false); } };
        inp.onblur = () => commit(true);
        g.appendChild(inp); requestAnimationFrame(() => { inp.focus(); inp.select(); });
      } else {
        const c = btn(isCustom && active ? `${cfg[mode]} ✎` : "✎", active && isCustom, () => { editing = mode; renderConfig(); }, { stay: true });
        c.title = "Custom"; c.setAttribute("aria-label", isCustom ? `Custom: ${cfg[mode]}` : "Custom");
        g.appendChild(c);
      }
      if (extra) extra(g);
    };
    const select = (label, value, options, onchange) => {
      const g = group();
      const sel = document.createElement("select"); sel.className = "cfgsel"; sel.setAttribute("aria-label", label);
      for (const [v, l] of options) { const o = document.createElement("option"); o.value = v; o.textContent = l; if (String(v) === String(value)) o.selected = true; sel.appendChild(o); }
      sel.onchange = () => { leavePage(); onchange(sel.value); };
      g.appendChild(sel);
    };
    const extras = () => {
      const g = group();
      const p = btn("punctuation", !!cfg.punct, () => set({ punct: !cfg.punct })); p.dataset.short = "punct."; g.appendChild(p);
      const n = btn("numbers", !!cfg.nums, () => set({ nums: !cfg.nums })); n.dataset.short = "nums"; g.appendChild(n);
    };
    const wordList = () => select("Word list", cfg.list, [["200", "Top 200"], ["1k", "Top 1,000"], ["5k", "Top 5,000"], ["10k", "Top 10,000"]], (v) => {
      cfg.list = v; saveSettings(cfg);
      newTest(test?.source.kind === "duo" ? duoSource() : { kind: test && test.source.kind === "drill" ? "drill" : "normal" });
    });

    if (tab === "words" || tab === "time") {
      sep();
      lengths(tab, tab === "time" ? (g) => {
        const f = btn("∞", cfg.mode === "flow", () => set({ mode: "flow" }));
        f.title = "Flow: no clock and no end; Esc finishes"; f.setAttribute("aria-label", "Flow: no clock");
        g.appendChild(f);
      } : null);
      if (tab === "words") {
        // a marathon: so many characters (a character is a metre), with km markers and splits
        select("Marathon", cfg.mode === "marathon" ? cfg.marathon : "", [["", cfg.mode === "marathon" ? "No marathon" : "Marathon…"], ...MARATHON.distances.map((d) => [d.id, d.menu])],
          (v) => set(v ? { mode: "marathon", marathon: v } : { mode: "words" }));
      }
      sep(); wordList(); extras();
    } else if (tab === "survival") {
      sep();
      const g = group(); g.innerHTML = `<span class="lbl">lives</span>`;
      for (const v of SURVIVAL.lives) g.appendChild(btn(String(v), test.opts.surv.lives === v, () => set({ survLives: v })));
      const r = btn("regen", test.opts.surv.regen, () => set({ survRegen: !cfg.survRegen }));
      r.title = `A life back after ${SURVIVAL.regenEvery} clean words in a row`;
      g.appendChild(r);
      sep();
      select("Speed floor", cfg.survFloor, SURVIVAL.floors.map((f) => [f, f ? `${f} wpm floor` : "No speed floor"]), (v) => set({ survFloor: +v }));
      extras();
    } else if (tab === "quote") {
      sep();
      const q = group();
      for (const [k, label] of [["any", "any length"], ["short", "short"], ["medium", "medium"], ["long", "long"]]) {
        const b = btn(label, cfg.quoteLen === k, () => { cfg.quoteLen = k; saveSettings(cfg); newTest(quoteSource(test.quote.id)); });
        if (QUOTE_LENGTHS[k].max || QUOTE_LENGTHS[k].min) b.title = QUOTE_LENGTHS[k].label + (QUOTE_LENGTHS[k].max && !QUOTE_LENGTHS[k].min ? `: up to ${QUOTE_LENGTHS[k].max} words` : QUOTE_LENGTHS[k].min && !QUOTE_LENGTHS[k].max ? `: ${QUOTE_LENGTHS[k].min}+ words` : `: ${QUOTE_LENGTHS[k].min} to ${QUOTE_LENGTHS[k].max} words`);
        q.appendChild(b);
      }
      const f = btn("", !!cfg.quoteFavs, () => { cfg.quoteFavs = !cfg.quoteFavs; saveSettings(cfg); newTest(quoteSource(test.quote.id)); });
      f.innerHTML = `${HEART(!!cfg.quoteFavs)} favourites`; f.className = "favbtn"; f.title = "Only quotes you've hearted";
      q.appendChild(f);
    } else if (tab === "drill") {
      const drillSet = (ch) => { Object.assign(cfg, ch); saveSettings(cfg); newTest({ kind: "drill" }); };
      const kind = test.source.drill || cfg.drill;
      sep();
      const kinds = group(); kinds.setAttribute("aria-label", "Which drill");
      for (const [k, label, title] of [["weak", "weak words", "Your slow and mistyped words, turning up more often"], ["slips", "slip types", "Words aimed at the kind of slip you make most"], ["ladder", "ladder", "Each weak word goes once you've typed it cleanly three times running"], ["sprint", "sprints", "An easy stretch, then one flat out, round after round; the sprints are tinted in the text"]]) {
        const b = btn(label, kind === k, () => drillSet({ drill: k })); b.title = title; kinds.appendChild(b);
      }
      sep();
      const focus = () => {
        const f = group(); f.setAttribute("aria-label", "What to drill");
        for (const [k, label, title] of [["both", "both", "Slips and slow words"], ["typos", "slips", "Words you mistype"], ["slow", "slow", "Words you type slower than usual"]]) {
          const b = btn(label, cfg.drillFocus === k, () => drillSet({ drillFocus: k })); b.title = title; f.appendChild(b);
        }
      };
      const length = () => { const len = group(); for (const v of PRESETS.drill) len.appendChild(btn(v, cfg.drillLen === v, () => drillSet({ drillLen: v }))); };
      if (kind === "weak") {
        length(); sep(); focus(); sep();
        const sh = group(); sh.innerHTML = `<span class="lbl">share</span>`; sh.title = "How much of the galley is your weak words";
        for (const v of [0.25, 0.4, 0.6]) sh.appendChild(btn(`${v * 100}%`, cfg.ratio === v, () => drillSet({ ratio: v })));
      } else if (kind === "slips") {
        length(); sep();
        const now = test.source.slip;
        select("Slip type", cfg.drillSlip, [["auto", `Your worst${cfg.drillSlip === "auto" && now ? ` (${SLIPS[now].short})` : ""}`], ...Object.entries(SLIPS).filter(([k]) => k !== "other").map(([k, v]) => [k, v.label[0].toUpperCase() + v.label.slice(1)])], (v) => drillSet({ drillSlip: v }));
      } else if (kind === "ladder") {
        const g = group(); g.innerHTML = `<span class="lbl">words</span>`;
        for (const v of LADDER.sizes) g.appendChild(btn(v, cfg.ladderSize === v, () => drillSet({ ladderSize: v })));
        sep(); focus(); sep();
        select("Ladder words from", cfg.ladderList, [["200", "From top 200"], ["1k", "From top 1,000"], ["5k", "From top 5,000"], ["10k", "From all lists"]], (v) => drillSet({ ladderList: v }));
      } else if (kind === "sprint") {
        const g = group(); g.innerHTML = `<span class="lbl">rounds</span>`;
        for (const v of SPRINT.rounds) g.appendChild(btn(v, cfg.sprintRounds === v, () => drillSet({ sprintRounds: v })));
        sep();
        const l = group(); l.innerHTML = `<span class="lbl">stretch</span>`; l.title = "Words in each stretch";
        for (const v of SPRINT.lengths) l.appendChild(btn(v, cfg.sprintLen === v, () => drillSet({ sprintLen: v })));
        sep();
        const pc = btn("easy pacer", !!cfg.sprintPacer, () => drillSet({ sprintPacer: !cfg.sprintPacer }));
        pc.title = "In the easy stretches, a faint caret at your usual pace to keep level with"; group().appendChild(pc);
      }
      // the ordinary words in between come from the word list chosen under Words and Time
    } else if (tab === "code") {
      sep();
      select("Script", test.source.idx, SNIPPETS.map((sn, i) => [i, `${i + 1}. ${sn.title}`]), (v) => newTest({ kind: "code", idx: +v }));
    } else if (tab === "duo") {
      const duoSet = (ch) => { Object.assign(cfg, ch); saveSettings(cfg); newTest(duoSource()); };
      sep();
      // the rule and how often to swap, in one choice (like the duo boards)
      const ruleOpts = [...RELAY.turns.map((v) => [`time:${v}`, `Relay, every ${v}s`]), ...RELAY.turns.map((v) => [`words:${v}`, `Word relay, every ${v}`]), ["tag:0", "Tag out"], ["split:0", "Split keyboard"]];
      const cur = cfg.duoRule === "time" || cfg.duoRule === "words" ? `${cfg.duoRule}:${cfg.duoTurn}` : `${cfg.duoRule}:0`;
      select("Swap rule", cur, ruleOpts, (v) => { const [rule, turn] = v.split(":"); duoSet({ duoRule: rule, ...(+turn ? { duoTurn: +turn } : {}) }); });
      if (cfg.duoRule === "time") { const g = group(), c = btn("clean handoff", !!cfg.duoClean, () => duoSet({ duoClean: !cfg.duoClean })); c.dataset.short = "clean"; c.title = "Let the word in hand finish before the swap (off: a hard cut, mid-word)"; g.appendChild(c); }
      sep();
      const len = group();
      for (const v of RELAY.lengths.time) len.appendChild(btn(`${v}s`, cfg.duoMode === "time" && cfg.duoLength === v, () => duoSet({ duoMode: "time", duoLength: v })));
      for (const v of RELAY.lengths.words) len.appendChild(btn(`${v}w`, cfg.duoMode === "words" && cfg.duoLength === v, () => duoSet({ duoMode: "words", duoLength: v })));
      sep(); wordList(); extras();
    }
    if (tab !== "today" && tab !== "duo" && test?.source.kind !== "room") { sep(); modsPicker(group("grp modswrap")); }
    renderNavs();
    fitConfig();
  }
  // Keep the bar on one line where it can: closer spacing first, then shorter labels (and ✦ alone for mods).
  function fitConfig() {
    const box = $("#config"); if (!box || !box.firstElementChild) return;
    const wrapped = () => { const kids = [...box.children].filter((k) => k.offsetParent); if (kids.length < 2) return false; const a = kids[0].getBoundingClientRect(), z = kids.at(-1).getBoundingClientRect(); return z.top >= a.bottom - 2; };
    box.classList.remove("tight", "tighter");
    box.querySelectorAll("[data-short]").forEach((b) => { if (b.dataset.full) b.textContent = b.dataset.full; });
    if (!wrapped()) return;
    box.classList.add("tight");
    if (!wrapped()) return;
    box.classList.add("tighter");
    box.querySelectorAll("[data-short]").forEach((b) => { b.dataset.full ||= b.textContent; b.textContent = b.dataset.short; b.title ||= b.dataset.full; });
  }
  addEventListener("resize", fitConfig);
  // ✦ mods: the modifiers, in a panel under the top bar. Toggling one starts the galley again with it.
  function modsPicker(g) {
    const on = cleanMods(cfg.mods), n = on.length + (cfg.sudden ? 1 : 0);
    const b = document.createElement("button"); b.type = "button"; b.className = "modsbtn";
    b.innerHTML = `✦<span class="lbl"> mods</span>${n ? ` <i class="badge">${n}</i>` : ""}`; b.setAttribute("aria-label", `Modifiers${n ? `, ${n} on` : ""}`); b.setAttribute("aria-expanded", String(modsOpen)); b.setAttribute("aria-pressed", String(n > 0));
    b.title = "Modifiers: optional rules to stack on a galley";
    b.onclick = () => { modsOpen = !modsOpen; todayOpen = false; renderConfig(); };
    g.appendChild(b);
    if (!modsOpen) return;
    const where = whereNow(), live = new Set(Object.keys(MODS).filter((id) => modsFor([id], where).length));
    const p = document.createElement("div"); p.className = "modspanel"; p.setAttribute("role", "dialog"); p.setAttribute("aria-label", "Modifiers");
    const note = (id) => id === "sudden" ? "no PP" : MODS[id].ranked === false ? "unranked" : MODS[id].pp > 1 ? `×${MODS[id].pp.toFixed(2)} PP` : "";
    const isOn = (id) => (id === "sudden" ? !!cfg.sudden : on.includes(id));
    const combo = comboOf(on);
    p.innerHTML = GROUPS.map(([grp, title]) => `<div class="mgroup"><h4>${title}</h4><div class="mchips">${Object.entries(MODS).filter(([, m]) => m.group === grp).map(([id, m]) => {
      const ok = id === "sudden" ? !test?.code && !test?.quote && !test?.survival && test?.source.kind !== "drill" && test?.source.kind !== "practice" : live.has(id);
      return `<button type="button" class="mchip" data-mod="${id}" aria-pressed="${isOn(id)}" ${ok ? "" : "disabled"} title="${esc(m.blurb)}${ok ? "" : " (Not in this kind of galley.)"}"><b>${esc(m.label)}</b>${note(id) ? `<small>${note(id)}</small>` : ""}</button>`;
    }).join("")}</div></div>`).join("") +
      `<div class="mfoot">${combo ? `<span class="mcombo">✦ ${esc(combo.name)}</span><span class="sub">${esc(combo.dek)}</span>` : `<span class="sub">Named combos: ${COMBOS.map((c) => `${esc(c.name)} (${c.mods.map((m) => MODS[m].label.toLowerCase()).join(" + ")})`).join(", ")}.</span>`}
        ${on.includes("deadline") ? `<label class="sub">Deadline pace <select class="cfgsel" id="dlPace">${DEADLINE.paces.map((v) => `<option value="${v}"${v === cfg.deadlinePace ? " selected" : ""}>${v} wpm</option>`).join("")}</select></label>` : ""}
        ${n ? `<button type="button" class="linkbtn" id="modsClear">Clear all</button>` : ""}</div>`;
    g.appendChild(p);
    placeInView(p);
    const again = () => { saveSettings(cfg); newTest(plain(test.source)); };
    p.querySelectorAll("[data-mod]").forEach((x) => x.onclick = () => {
      const id = x.dataset.mod;
      if (id === "sudden") cfg.sudden = !cfg.sudden; else cfg.mods = toggleMod(cfg.mods, id);
      again();
    });
    p.querySelector("#dlPace")?.addEventListener("change", (e) => { cfg.deadlinePace = +e.target.value; again(); });
    p.querySelector("#modsClear")?.addEventListener("click", () => { cfg.mods = []; cfg.sudden = false; again(); });
  }
  // a pop-out panel opens under its button towards the side with room, and never past the window's edge
  function placeInView(el) {
    el.style.left = "0"; el.style.right = "auto"; el.style.transform = "";
    const r = el.getBoundingClientRect(), room = document.documentElement.clientWidth - 12;
    if (r.right > room) el.style.transform = `translateX(${Math.round(room - r.right)}px)`;
    const r2 = el.getBoundingClientRect();
    if (r2.left < 12) el.style.transform = `translateX(${Math.round(12 - r.left)}px)`;
  }
  // where the galley on screen is, for which modifiers apply to it
  const whereNow = () => !test ? { kind: "normal", mode: cfg.mode } : { kind: test.source.kind, mode: test.code ? "code" : test.quote ? "quote" : test.flow ? "flow" : test.opts.mode, code: test.code, quote: !!test.quote, race: !!test.race };
  // a click anywhere else closes the Today menu and the modifiers
  document.addEventListener("click", (e) => {
    if (todayOpen && !e.target.closest(".todaywrap")) { todayOpen = false; renderConfig(); }
    if (modsOpen && e.target.isConnected && !e.target.closest(".modswrap")) { modsOpen = false; renderConfig(); }
  });
  function renderNavs() {
    const navs = $("#navs"); if (!navs) return;
    navs.replaceChildren();
    const nav = (cls, html, onclick, id, title) => { const b = document.createElement("button"); b.type = "button"; b.className = cls; b.id = id; b.innerHTML = html; b.onclick = onclick; if (title) b.title = title; navs.appendChild(b); };
    nav("navbtn" + (location.hash.startsWith("#room") ? " on" : ""), `${ICON_FLAG}Race${room ? ` <i class="badge" title="You're in room ${room.code}">${room.code}</i>` : ""}`, () => { location.hash = room ? "room=" + room.code : "room"; }, "openRoom", "Race friends in a private room");
    nav("navbtn" + (location.hash === "#quotes" ? " on" : ""), `${ICON_QUOTE}Quotes${queueCount ? ` <i class="badge" title="${queueCount} to review">${queueCount}</i>` : ""}`, () => { location.hash = "quotes"; }, "openQuotes");
    nav("navbtn" + (location.hash === "#boards" ? " on" : ""), `${ICON_PODIUM}Boards`, () => { location.hash = "boards"; }, "openBoards");
    nav("navbtn" + (location.hash === "#stats" ? " on" : ""), `${ICON_CHART}Stats${annualNew ? ` <i class="badge" title="Your year in galleys is out">annual</i>` : editionNew ? ` <i class="badge" title="A new weekly edition is out">new</i>` : ""}`, () => { location.hash = annualNew ? "annual" : editionNew ? "edition" : "stats"; }, "openStats");
    nav("navbtn icon", ICON_GEAR, () => { location.hash = location.hash === "#settings" ? "" : "settings"; }, "openSettings", "Settings");
    $("#openSettings").setAttribute("aria-label", "Settings");
    if (accountsEnabled) {
      if (user) {
        const first = (user.name || user.email || "Account").split(/[ @]/)[0];
        const title = `${first} · ${sync === "syncing" ? "syncing…" : sync === "error" ? `not synced: ${syncError}` : "synced"}`;
        nav("navbtn acct", `<i class="dot ${sync}"></i>${esc(first.slice(0, 1).toUpperCase())}`, () => { location.hash = "stats"; }, "openAccount", title);
        $("#openAccount").setAttribute("aria-label", `Your account: ${title}`);
      } else {
        nav("navbtn", "Sign in", signIn, "signIn", "Sign in with Google to keep your progress on every device");
      }
    }
  }

  /* ---------- the daily board ---------- */
  // The Cloud Function checks the galley and posts it a few seconds after it's saved.
  async function showBoardPlace(result, band) {
    if (!cloud?.dailyEntry || !band) return;
    const board = result.kind === "dsurv" ? "dsurv" : "daily";
    const note = document.createElement("div"); note.className = "note"; note.textContent = `Checking your ${board === "dsurv" ? "daily survival run" : "daily"} for the board…`;
    band.appendChild(note);
    for (let i = 0; i < 10; i++) {
      await new Promise((ok) => setTimeout(ok, i ? 2000 : 1500));
      if (!note.isConnected) return;
      try {
        const e = await cloud.dailyEntry(result.day, user.uid, board);
        if (e && e.resultId === result.id) {
          const p = await cloud.dailyPlace(result.day, board === "dsurv" ? e.rank : e.score, board);
          note.textContent = `On today's board: ${ordinal(p.place)} of ${p.of}.`;
          return;
        }
        if (e) { note.textContent = "Your first attempt today is already on the board; retries don't change it."; return; }
      } catch { /* try again */ }
    }
    note.textContent = "Not on the board yet. It may still be checking; look on the Boards page in a minute.";
  }
  async function showPpPlace(result, band) {
    if (!cloud?.ppEntry || !band) return;
    const note = document.createElement("div"); note.className = "note"; note.textContent = "Checking this galley for the PP board…";
    band.appendChild(note);
    for (let i = 0; i < 10; i++) {
      await new Promise((ok) => setTimeout(ok, i ? 2000 : 1500));
      if (!note.isConnected) return;
      try {
        const e = await cloud.ppEntry(user.uid);
        if (e && (e.plays || []).some((p) => p.id === result.id)) {
          const p = await cloud.ppPlace(e.pp);
          note.textContent = `PP board: ${ordinal(p.place)} of ${p.of}, with ${Math.round(e.pp).toLocaleString("en-IE")} PP.`;
          checkRival(e);
          return;
        }
      } catch { /* try again */ }
    }
    note.textContent = "The PP board hasn't caught up with this galley yet; it'll be there shortly.";
  }

  // A galley of a preset kind: where it put you on that kind's board (the server checks it first)
  async function showModePlace(result, band) {
    if (!cloud?.boardEntry || !band) return;
    const key = modeBoardKey(result), name = `mode-${key}`, order = result.mode === "survival" ? "rank" : "score";
    const note = document.createElement("div"); note.className = "note"; note.textContent = `Checking this galley for the ${modeBoardLabel(key)} board…`;
    band.appendChild(note);
    for (let i = 0; i < 10; i++) {
      await new Promise((ok) => setTimeout(ok, i ? 2000 : 1500));
      if (!note.isConnected) return;
      try {
        const e = await cloud.boardEntry(name, user.uid);
        if (e && (e.resultId === result.id || i >= 3)) {
          const [all, home] = await Promise.all([cloud.boardPlace(name, order, e[order]), myCountry ? cloud.boardPlace(name, order, e[order], myCountry) : null]);
          note.innerHTML = `${e.resultId === result.id ? "A new best on" : "Your best stands on"} the <a href="#boards">${esc(modeBoardLabel(key))}</a> board: ${ordinal(all.place)} of ${all.of}${home ? `, ${ordinal(home.place)} in ${esc(countryName(myCountry))}` : ""}.`;
          return;
        }
      } catch { /* try again */ }
    }
    note.textContent = "The board hasn't caught up with this galley yet; look on the Boards page in a minute.";
  }

  /* ---------- rivals ---------- */
  // Someone just above you on the PP board. Pass them and it's news; then there's a new one.
  const RIVAL_KEY = "retype-rival";
  const loadRival = () => { try { return JSON.parse(localStorage.getItem(RIVAL_KEY)); } catch { return null; } };
  const saveRival = (r) => { try { r ? localStorage.setItem(RIVAL_KEY, JSON.stringify(r)) : localStorage.removeItem(RIVAL_KEY); } catch { /* fine */ } };
  async function checkRival(me) {
    if (!cloud?.ppAbove || !user || !me) return;
    try {
      let rv = loadRival();
      if (rv && rv.uid === user.uid) rv = null;
      if (rv) { const cur = await cloud.ppEntry(rv.uid); rv = cur ? { ...rv, pp: cur.pp, name: cur.name || rv.name } : null; }
      const band = doneBand.querySelector(".doneIn > div");
      if (rv && me.pp > rv.pp) {
        const clip = `<div class="clip"><small>Extra! Extra!</small><b>${esc(myName())} overtakes ${esc(rv.name)} on the PP board</b><span>Your rival is behind you now.</span></div>`;
        const clips = band?.querySelector(".clips");
        if (clips) clips.insertAdjacentHTML("afterbegin", clip); else band?.insertAdjacentHTML("beforeend", `<div class="clips">${clip}</div>`);
        toast(`You passed your rival, ${rv.name}!`, "lv"); playBell(cfg.bell);
        state = { ...state, feats: addFeats(state.feats, state.feats.rival ? [] : [{ id: "rival", d: rv.name }], Date.now()) };
        store.set("feats", state.feats);
        rv = null;
      }
      if (!rv) { const up = await cloud.ppAbove(me.pp); rv = up && up.uid !== user.uid ? { uid: up.uid, name: up.name, pp: up.pp } : null; }
      saveRival(rv);
      if (rv && band && !band.querySelector(".rivalline")) band.insertAdjacentHTML("beforeend", `<div class="note rivalline">Your rival: <b>${esc(rv.name)}</b>, ${Math.max(0.1, rv.pp - me.pp).toFixed(1)} PP ahead. <a href="#boards">The board →</a></div>`);
    } catch (e) { console.warn("Couldn't check on your rival", e); }
  }

  /* ---------- accounts ---------- */
  async function runSync() {
    if (!user || !cloud) return;
    sync = "syncing"; renderNavs();
    try {
      state = await syncAccount({ store, cloud, uid: user.uid, state });
      sync = "synced"; syncError = "";
    } catch (e) {
      console.warn("Sync failed", e);
      sync = "error"; syncError = e?.code || e?.message || "unknown error";
    }
    updateStanding();
    if (!statsView.hidden) route();
  }
  async function signIn() {
    const c = cloud || (await cloudReady);
    if (!c) { toast("Sign-in isn't available right now."); return; }
    try { await c.signIn(); }
    catch (e) {
      if (e?.code === "auth/popup-closed-by-user" || e?.code === "auth/cancelled-popup-request") return;
      if (e?.code === "auth/popup-blocked") toast("Your browser blocked the sign-in window. Allow pop-ups for this site and try again.");
      else toast(`Couldn't sign in (${e?.code || "unknown error"}).`);
    }
  }
  async function signOut() {
    if (room) await leaveRoom();
    if (!cloud) return;
    await cloud.signOut();
    user = null; sync = "idle"; admin = false; shared = new Map(); queueCount = 0; myCountry = "";
    clearTimeout(savedTimer); forgetSaved(); myQuotes = []; favs = {}; deleted = {};
    await forgetAccount(store);
    state = await loadProgress(store);
    toast("Signed out. Your progress, quotes and favourites are safe in your account; this browser starts fresh.");
    updateStanding();
    newTest({ kind: "normal" });
    route();
  }
  cloudReady.then((c) => {
    cloud = c;
    if (!c) return;
    // a guest gets everyone's quotes too; only refetched when the cached copy is stale
    if (Date.now() - community.at > STALE) refreshQuotes().catch((e) => console.warn("Couldn't load shared quotes", e));
    c.onUser(async (u) => {
      if (u && (!user || user.uid !== u.uid)) {
        const first = !(await store.get("account"));
        user = u;
        await runSync();
        try { boardName = await ensureProfile({ cloud: c, user: u }); } catch (e) { console.warn("Couldn't set up the board name", e); }
        c.getProfile?.(u.uid).then((p) => { myCountry = p?.country || ""; }).catch(() => {});
        resumeRoom();
        ensurePpBoard({ cloud: c, uid: u.uid, state }).catch((e) => console.warn("Couldn't score older galleys for the PP board", e));
        if (c.isAdmin) { admin = await c.isAdmin(u.uid); refreshQueueCount(); }
        syncSaved().then(() => { if (location.hash === "#quotes") route(); });
        refreshQuotes().then(() => { if (location.hash === "#quotes") route(); }).catch((e) => console.warn("Couldn't load shared quotes", e));
        if (first && sync === "synced") toast(`Signed in as ${u.name || u.email}. Your galleys are now saved to your account.`);
      } else if (!u && user) {
        user = null; sync = "idle"; admin = false; shared = new Map(); queueCount = 0; updateStanding();
      }
    });
  });

  function applyConfig(mode, v) {
    cfg.mode = mode; cfg[mode] = v; saveSettings(cfg);
    newTest({ kind: "normal" });
  }

  /* ---------- settings page ---------- */
  // Every setting, in sections, with a search bar. Changing one updates it in place (no redraw),
  // so the search and scroll stay put.
  const slug = (t) => t.toLowerCase().replace(/[^a-z]+/g, "-");
  function renderSettings(view = statsView) {
    const sections = [];
    for (const s of SETTINGS) {
      if (s.section) sections.push({ name: s.section, blurb: s.blurb, rows: [] });
      else sections.at(-1).rows.push(s);
    }
    const find = (...parts) => esc(parts.join(" ").toLowerCase());
    const row = (s) => `<div class="opt" data-row="${s.key}" data-find="${find(s.label, s.help || "", s.options.map((o) => o[1]).join(" "))}">
      <div class="txt"><div class="t">${s.label}</div>${s.help ? `<div class="h">${s.help}</div>` : ""}</div>
      <div class="seg" role="group" aria-label="${s.label}">${s.options.map(([v, l]) => `<button type="button" data-k="${s.key}" data-v='${JSON.stringify(v)}' aria-pressed="${String(cfg[s.key]) === String(v)}">${l}</button>`).join("")}${s.custom ? customBox(s) : ""}</div></div>`;
    // a number of your own, beside the presets (lit up when it's the one in use)
    const customBox = (s) => { const own = !s.options.some(([v]) => String(v) === String(cfg[s.key])); return `<input type="number" class="segnum${own ? " on" : ""}" data-ck="${s.key}" min="${s.custom[0]}" max="${s.custom[1]}" step="1" value="${own ? cfg[s.key] : ""}" placeholder="custom" aria-label="${s.label}: your own value, ${s.custom[0]} to ${s.custom[1]}">`; };
    // the desk: earned pencils, papers and inks; locked ones say what they need
    const have = deskHave();
    // a little sample of each, drawn with the live colours, so picking one shows it straight away
    const PREVIEW = {
      pencil: `<div class="dprev pen" aria-hidden="true"><span class="ok">type</span><span class="bad">w<i class="fix">r</i></span><span class="todo">iter</span><i class="caret"></i></div>`,
      paper: `<div class="dprev receipt" aria-hidden="true"><b>CORRATYPE</b><span>GALLEY 0042 · 25 WORDS</span><span class="rr"><span>pencil</span><span>ok</span></span><span class="rr bad"><span>margin</span><span>1 MISS</span></span></div>`,
      ink: `<div class="dprev stampwrap" aria-hidden="true"><div class="stamp grade clean mini"><b>SS</b><span>perfect</span></div></div>`
    };
    const deskRow = (kind, title, help) => `<div class="opt" data-find="${find(title, help, "desk colour unlock")}"><div class="txt"><div class="t">${title}</div><div class="h">${help}</div></div>${PREVIEW[kind]}<div class="seg desk" role="group" aria-label="${title}">` +
      UNLOCKS[kind].map((it) => {
        const open = isUnlocked(it, have), on = chosen(kind, cfg[kind], have).id === it.id;
        const sw = it.color ? `<i class="sw" style="background:${it.color}"></i>` : "";
        return `<button type="button" data-desk="${kind}" data-id="${it.id}" aria-pressed="${on}" ${open ? "" : `disabled title="${esc(needs(it, (id) => featById(id)?.hint || id, rowLabel))}"`}>${sw}${esc(it.label)}${open ? "" : `<small>${it.level != null ? `Level ${it.level}` : it.row != null ? "Type case" : "Headline"}</small>`}</button>`;
      }).join("") + `</div></div>`;
    const extra = {
      Layout: `<h3 class="subsec">Desk</h3>` + deskRow("pencil", "Pencil", "The caret and the proof marks. More colours come with levels and headlines.") +
        deskRow("paper", "Till roll", "The paper your receipts print on.") + deskRow("ink", "Stamp ink", "The finish stamp."),
      Quotes: `<div class="opt" data-find="${find("your quotes add share manage")}"><div class="txt"><div class="t">Your quotes</div><div class="h">Add your own, share them, and heart favourites.</div></div><div class="dact"><button type="button" id="manageQuotes">Open Quotes</button></div></div>`
    };
    const card = (sec) => `<section class="scard setcard" id="set-${slug(sec.name)}" data-sec="${esc(sec.name)}"><h2>${sec.name}</h2>${sec.blurb ? `<p class="sub">${sec.blurb}</p>` : ""}${sec.rows.map(row).join("")}${extra[sec.name] || ""}</section>`;
    const keys = `<section class="scard setcard" id="set-keys" data-sec="Keys"><h2>Keys</h2><div class="opt" data-find="${find("keys keyboard shortcuts tab esc enter backspace search")}"><div class="keys"><kbd>tab</kbd><span>New galley (also from the results)</span><kbd>esc</kbd><span>Restart the same galley, finish a flow session, or leave a page</span><kbd>enter</kbd><span>Practise weak words, from the results</span><kbd>ctrl</kbd><span>with backspace, delete the whole word</span><kbd>/</kbd><span>Search settings, on this page</span></div></div></section>`;
    const data = `<section class="scard setcard" id="set-data" data-sec="Data"><h2>Data</h2><div class="opt" data-find="${find("data reset settings defaults clear progress")}"><div class="txt"><div class="t">Reset settings</div><div class="h">Settings are saved in this browser only. Your progress can be cleared from the Stats page.</div></div><div class="dact"><button type="button" id="resetSettings">Reset all settings</button></div></div></section>`;
    const about = `<section class="scard setcard" id="set-whats-new" data-sec="What's new"><h2>What's new</h2><p class="sub">Corratype v${VERSION}</p>${CHANGELOG.map((e) => `<div class="opt chg" data-find="${find("what's new changelog version updates fixes", e.version, e.title, e.changes.join(" "))}"><div class="txt"><div class="t">${esc(e.title)} <span class="ver">v${e.version}</span></div><ul>${e.changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul></div></div>`).join("")}</section>`;
    const navNames = [...sections.map((x) => x.name), "Keys", "Data", "What's new"];
    view.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap">
        <h1>Settings</h1>
        <button type="button" class="go" id="setBack">Back to typing <kbd>esc</kbd></button>
      </div>
      <p class="lede">Saved in this browser as you change them.</p>
      <div class="setlayout">
        <nav class="setnav" aria-label="Sections">
          <input type="search" id="setFind" placeholder="Search settings" aria-label="Search settings" autocomplete="off" spellcheck="false"><kbd class="slash">/</kbd>
          ${navNames.map((n) => `<button type="button" data-go="set-${slug(n)}">${esc(n)}</button>`).join("")}
        </nav>
        <div class="setmain">${sections.map(card).join("")}${keys}${data}${about}<div class="empty setnone" hidden>No settings match that. Try a shorter word.</div></div>
      </div>`;
    const v = view;
    const refreshWhen = () => SETTINGS.forEach((s) => { if (s.when) v.querySelector(`[data-row="${s.key}"]`)?.classList.toggle("off-when", !s.when(cfg)); });
    refreshWhen();
    // search: every word has to match the setting's name, help, choices or section
    const search = v.querySelector("#setFind");
    const filter = () => {
      const q = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      let any = false;
      v.querySelectorAll(".setcard").forEach((c) => {
        const sec = c.dataset.sec.toLowerCase();
        let n = 0;
        c.querySelectorAll(".opt").forEach((o) => { const hit = !q.length || q.every((w) => o.dataset.find.includes(w) || sec.includes(w)); o.classList.toggle("nomatch", !hit); if (hit && !o.classList.contains("off-when")) n++; });
        c.hidden = q.length > 0 && !n; any ||= !c.hidden;
        v.querySelector(`[data-go="${c.id}"]`)?.classList.toggle("dim", c.hidden);
      });
      v.querySelector(".setnone").hidden = any;
    };
    search.oninput = filter;
    search.onkeydown = (e) => { if (e.key === "Escape") { e.preventDefault(); if (search.value) { search.value = ""; filter(); } else location.hash = ""; } };
    v.querySelectorAll("[data-go]").forEach((b) => b.onclick = () => v.querySelector("#" + b.dataset.go)?.scrollIntoView({ behavior: "smooth", block: "start" }));
    v.querySelector("#setBack").onclick = () => { location.hash = ""; };
    v.querySelectorAll("[data-desk]").forEach((b) => b.onclick = () => {
      cfg[b.dataset.desk] = b.dataset.id; saveSettings(cfg); applyDisplay();
      b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    });
    v.querySelectorAll(".seg:not(.desk) button").forEach((b) => b.onclick = () => {
      const s = SETTINGS.find((x) => x.key === b.dataset.k);
      cfg[s.key] = JSON.parse(b.dataset.v); saveSettings(cfg); applyDisplay();
      b.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      const own = b.parentElement.querySelector("[data-ck]"); if (own) { own.value = ""; own.classList.remove("on"); }
      refreshWhen(); filter();
      if (s.quote) { if (test && test.quote && !test.ended) newTest(quoteSource(test.quote.id)); return; }
      if (s.restart && test && !test.ended && (!test.code || s.key === "indent" || s.key === "size" || s.key === "font")) restart();
    });
    v.querySelectorAll("[data-ck]").forEach((inp) => {
      const s = SETTINGS.find((x) => x.key === inp.dataset.ck);
      const commit = () => {
        const n = Math.round(+inp.value);
        if (!inp.value || !Number.isFinite(n)) return;
        const val = Math.max(s.custom[0], Math.min(s.custom[1], n));
        inp.value = val; cfg[s.key] = val; saveSettings(cfg); applyDisplay();
        inp.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(JSON.parse(x.dataset.v) === val)));
        inp.classList.toggle("on", !s.options.some(([o]) => o === val));
        if (s.restart && test && !test.ended && !test.code) restart();
      };
      inp.onchange = commit;
      inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); commit(); inp.blur(); } };
    });
    v.querySelector("#manageQuotes").onclick = () => { location.hash = "quotes"; };
    v.querySelector("#resetSettings").onclick = () => {
      Object.keys(cfg).forEach((k) => delete cfg[k]); Object.assign(cfg, DEFAULTS); saveSettings(cfg); applyDisplay();
      if (test && !test.ended) restart();
      renderConfig(); renderSettings(v); toast("Settings reset.");
    };
  }

  /* ---------- what's new ---------- */
  // A small note in the corner when there's a release you haven't seen, with its version.
  function whatsNew() {
    let last = null;
    try { last = localStorage.getItem("retype-version"); localStorage.setItem("retype-version", VERSION); } catch { return; }
    if (!state.totals.galleys && !last) return; // a first visit: the welcome says enough
    const fresh = unseen(last);
    if (!fresh.length) return;
    const top = fresh[0], more = fresh.length - 1;
    document.body.insertAdjacentHTML("beforeend", `<aside class="whatsnew" id="whatsNew" role="status" aria-label="What's new">
      <button type="button" class="x" aria-label="Dismiss">×</button>
      <div class="wn-head">New · <span class="ver">v${top.version}</span></div>
      <div class="wn-title">${esc(top.title)}</div>
      <ul>${top.changes.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
      <button type="button" class="linkbtn" id="wnAll">${more ? `And ${more} more ${more === 1 ? "update" : "updates"} since you were last here` : "All updates"}</button>
    </aside>`);
    const el = $("#whatsNew"), close = () => { el.classList.add("out"); setTimeout(() => el.remove(), 250); };
    el.querySelector(".x").onclick = () => { close(); focusInput(); };
    $("#wnAll").onclick = () => { close(); location.hash = "settings"; setTimeout(() => $("#set-whats-new")?.scrollIntoView({ block: "start" }), 50); };
  }

  /* ---------- lifecycle ---------- */
  function focusInput() { if (test && !test.ended && statsView.hidden) input.focus(); }
  function newTest(source) {
    clearInterval(ticker); clearInterval(metro); clearTimeout(idleTimer); clearInterval(modTimer); stopGhost(); stopRace(); closeCeremony?.();
    document.body.classList.remove("ended", "typing-now", "quiet", "locked");
    doneBand.hidden = true;
    if (source.kind === "drill" && !source.built) source = buildDrill(source);
    const code = source.kind === "code", practice = source.kind === "practice", quoteMode = source.kind === "quote" || (source.kind === "room" && source.opts?.mode === "quote");
    // survival is its own kind of run; a mixed galley started from it falls back to words
    const mode = (cfg.mode === "survival" || cfg.mode === "marathon") && source.kind !== "normal" ? "words" : cfg.mode;
    const o = source.opts || { mode, length: mode === "time" ? cfg.time : mode === "marathon" ? distanceById(cfg.marathon).chars : cfg.words, list: cfg.list, punct: cfg.punct, nums: cfg.nums, sudden: cfg.sudden, ...(mode === "survival" ? { surv: survivalOpts(cfg) } : {}) };
    const flow = !code && !practice && !quoteMode && o.mode === "flow";
    const survival = (source.kind === "normal" || source.kind === "dsurv" || source.kind === "room") && o.mode === "survival";
    const marathon = source.kind === "normal" && !code && !practice && !quoteMode && o.mode === "marathon";
    const infinite = !code && !practice && !quoteMode && (o.mode === "time" || flow || survival || marathon);
    const seed = source.seed ?? randomSeed(), rand = mulberry32(seed);
    const genOpts = { rand, list: o.list, weak: source.weak || null, ratio: source.ratio || 0, punct: o.punct, nums: o.nums };
    // modifiers: yours, or a challenger's (so you type under the same rules); none in races or the dailies
    const where = { kind: source.kind, mode: code ? "code" : quoteMode ? "quote" : flow ? "flow" : o.mode, code, quote: quoteMode, race: source.kind === "room" };
    const mods = modsFor(source.mods ?? (source.kind === "challenge" || source.from ? [] : cfg.mods), where);
    const tmod = textMod(mods);
    const gen = (n) => (tmod ? modWords(tmod, n, genOpts) : genWords(n, genOpts));
    let targets, lineNo = null, snippet = null, lines = null, ladder = null;
    if (code) {
      snippet = SNIPPETS[source.idx];
      lines = scriptLines(snippet.code, cfg.indent);
      const typable = lines.filter((l) => !l.blank);
      targets = typable.map((l) => l.target); lineNo = typable.map((l) => l.n);
    } else if (practice || (source.kind === "drill" && source.drill === "slips")) targets = source.words.slice();
    else if (quoteMode) targets = quoteWords(source.quote.text);
    else if (survival) targets = nextBatch([], { rand, punct: o.punct, nums: o.nums });
    else if (source.kind === "drill" && source.drill === "ladder" && source.words.length >= 3) { ladder = newLadder(source.words); targets = nextRound(ladder, rand); }
    else targets = gen(infinite ? 80 : o.length);
    // a marathon's course: words up to the line and no further
    let course = null;
    if (marathon) {
      const c = toTheLine(targets, { covered: 0, n: 0 }, o.length);
      targets = c.words; course = { distance: o.length, covered: c.covered, n: c.n, done: c.done, off: [], nextKm: 1, laps: [] };
    }
    const sprint = source.kind === "drill" && source.drill === "sprint";
    // the accuracy gate: solo galleys only, and not sprints, which are meant to be ragged at the edges
    const gate = cfg.gate && !survival && !sprint && ["normal", "drill", "practice", "quote", "challenge", "code"].includes(source.kind) ? cfg.gate : 0;
    test = {
      ladder, sprint: sprint ? { len: source.len, pace: source.pace, pacer: source.pacer, kind: null, pacing: null } : null, gate, gated: false, faded: false,
      source: { ...source, seed }, seed, rand, genOpts, targets, typed: targets.map(() => ""), werr: targets.map(() => 0),
      cur: 0, first: 0, committed: 0, infinite, flow, limit: o.mode === "time" && infinite ? o.length : null, opts: o,
      sudden: !!o.sudden && !code && !practice && !flow && !quoteMode && !survival && !marathon, died: false, marathon: course, fixedEnd: !!course?.done, quote: quoteMode ? source.quote : null,
      // your best run of this kind, flagged on the galley where it ended
      ghost: survival && source.kind === "normal" ? (state.bests[modeKey({ kind: "normal", mode: "survival", surv: o.surv, punct: o.punct, nums: o.nums, mods })]?.words ?? null) : null, beatGhost: false,
      survival, lives: survival ? o.surv.lives : null, charged: new Set(), cleanRun: 0, commits: [], floorSince: 0, floorAt: 0, lost: { miss: 0, slow: 0 }, regained: 0,
      startT: null, pausedTotal: 0, pauseStart: null, lastT: null, gap: false, keys: [], ended: false,
      total: 0, okKeys: 0, okChars: 0, streak: 0, best: 0, corrections: [],
      code, snippet, lines, lineNo, tok: null, layout: code ? "page" : cfg.layout,
      racer: null, raceOut: null, starts: [0], lastResult: null, gen,
      // modifiers (core/mods.js), each a flag the typing desk checks
      mods, lock: mods.includes("lockout"), nobs: mods.includes("nobs"), proof: mods.includes("proof"), blind: mods.includes("blind"),
      fog: mods.includes("fog"), hidden: mods.includes("hidden"), typewriter: mods.includes("typewriter"), press: mods.includes("press") ? { by: null } : null,
      ink: mods.includes("ink") ? { left: 0, max: 0 } : null, dl: mods.includes("deadline") ? { pace: DEADLINE.paces.includes(source.deadline) ? source.deadline : cfg.deadlinePace, open: 0 } : null,
      reopened: null, forfeit: false, lineChars: 0,
      // duos: whose turn it is (core/relay.js); online adds the room, the team and your seat
      duo: source.kind === "duo" || source.duo ? { ...source.duo, names: source.duo?.names || cfg.duoNames.slice(0, 2), active: 0, slips: 0, owner: null, last: 0 } : null
    };
    if (test.ink) test.ink.left = test.ink.max = inkFor({ mode: where.mode, length: o.length, words: targets.length });
    if (test.press && !infinite) {
      // the pretend print deadline: these words at your usual speed, rounded up to the next 5 seconds
      const chars = targets.reduce((t, w) => t + w.length + 1, 0);
      test.press.by = Math.ceil((chars / 5 / Math.max(15, myPace())) * 60 / 5) * 5 + 5;
    } else if (test.press && o.mode === "time" && !flow) test.press.by = o.length;
    for (const [cls, on] of [["blindmod", test.blind], ["hiddenmod", test.hidden], ["mirrormod", mods.includes("mirror")], ["nocaretmod", mods.includes("nocaret")], ["fogmod", test.fog]]) stage.classList.toggle(cls, !!on);
    stage.classList.remove("reveal");
    document.body.classList.toggle("nightshift", mods.includes("night"));
    stage.classList.toggle("duo", !!test.duo); stage.classList.remove("baton"); stage.dataset.player = "0";
    if (test.duo?.online) {
      // an online relay: this copy of the galley follows your partner's keys as well as yours
      const o = test.duo.online, d = test.duo;
      d.online = { ...o, out: [], outN: 0, timer: null, pending: new Map(), ends: new Map(), unsub: null };
      d.active = d.solo || d.rule === "sync" ? d.seat : 0; stage.dataset.player = String(d.active);
      if (d.rule !== "sync" && !d.solo && room) d.online.unsub = room.api.watchKeys(o.code, o.round, o.tid, onRelayBatch);
    }
    setSoft(mods.includes("night"));
    document.body.classList.toggle("flow", flow);
    document.body.classList.toggle("marathon", marathon);
    stage.classList.toggle("galley", test.layout === "galley");
    stage.classList.toggle("page", test.layout === "page");
    stage.classList.toggle("code", code);
    stage.classList.remove("heat1", "heat2", "heat3", "sprinting");
    if (!$("#pace")) stage.insertAdjacentHTML("beforeend", `<div id="pace" class="pace" aria-hidden="true"><i></i></div>`);
    if (!$("#paperStat")) stage.insertAdjacentHTML("beforeend", `<div id="paperStat" class="paperstat" aria-hidden="true"><b></b><span></span></div>`);
    if (!$("#modHud")) stage.insertAdjacentHTML("beforeend", `<div id="modHud" class="modhud" aria-live="polite"></div>`);
    document.documentElement.style.setProperty("--fs", FS[test.layout][cfg.size] + "px");
    wordEls = []; track.replaceChildren();
    if (test.layout === "page") track.appendChild(pencil); else stage.appendChild(pencil);
    pencil.style.transform = ""; track.style.transform = "";
    test.rendered = 0;
    code ? renderCode() : renderFrom(0, AHEAD);
    during.hidden = false; after.hidden = true;
    pencil.classList.add("idle");
    // the best to pace against: same kind of galley (only ordinary ones keep bests)
    test.paceBest = !code && !quoteMode && !practice && !survival && !flow && source.kind === "normal"
      ? state.bests[modeKey({ kind: "normal", mode: o.mode, length: o.mode === "time" ? o.length : targets.length, list: o.list, punct: o.punct, nums: o.nums, sudden: o.sudden, mods })]?.score ?? null
      : null;
    startReceipt(); renderCorrections(); renderConfig(); updateTag(); updateLive(); drawHud(); updateStanding();
    measure(); placeCaret(true);
    if (source.kind === "room") setUpRace(source);
    else if (source.ghost) raceAgainst({ ...source.ghost, who: "your ghost" }); else wantBestGhost();
    focusInput();
  }
  // A drill, built from what you've typed so far. The words are kept on the source, so Esc gives
  // the same galley; Tab and Next build it afresh. source.drill/slip override the bar's choice
  // (the coach uses that). Kinds: weak words, slip types, the clean ladder, sprint intervals.
  // drills only use words from the word lists (the top 10,000), never names or odd words from quotes or code
  // (the ladder can be narrowed to one list; "all" is the top 10,000, which holds every list)
  const drillSets = {};
  const drillWords = (list = "10k") => (drillSets[list] ||= new Set((LISTS[list] || LISTS["10k"]).words));
  function buildDrill(source) {
    const drill = source.drill || cfg.drill || "weak";
    const opts = { mode: "words", length: cfg.drillLen, list: cfg.list, punct: cfg.punct, nums: cfg.nums, sudden: false };
    if (drill === "slips") {
      const profile = slipProfile(state.recent);
      const type = source.slip || (cfg.drillSlip !== "auto" && SLIPS[cfg.drillSlip] ? cfg.drillSlip : profile.worst || "swap");
      const d = slipDrill(type, profile, { rand: mulberry32(randomSeed()), list: cfg.list, n: cfg.drillLen });
      return { kind: "drill", built: true, drill, slip: type, words: d.words, about: d.about, seen: profile.counts[type], galleys: profile.galleys, opts: { ...opts, punct: false, nums: false } };
    }
    if (drill === "ladder") {
      const words = drillPool(state.weak, { focus: cfg.drillFocus, n: cfg.ladderSize, only: drillWords(cfg.ladderList) }).map((x) => x.word);
      return { kind: "drill", built: true, drill, words, focus: cfg.drillFocus, from: cfg.ladderList, opts: { ...opts, length: 25, punct: false, nums: false } };
    }
    if (drill === "sprint") {
      // the easy pace: your usual speed lately (ordinary galleys of 15+ words), or the target pace
      const usual = state.recent.filter((r) => (r.mode === "words" || r.mode === "time") && r.kind !== "drill" && (r.wordsDone || 0) >= 15).slice(0, 10);
      const pace = usual.length >= 3 ? Math.round(usual.reduce((t, r) => t + r.wpm, 0) / usual.length) : cfg.pace;
      return { kind: "drill", built: true, drill, rounds: cfg.sprintRounds, len: cfg.sprintLen, pace, pacer: !!cfg.sprintPacer,
        opts: { ...opts, mode: "words", length: sprintWords(cfg.sprintRounds, cfg.sprintLen) } };
    }
    // weak words: your worst right now (weighted, so the worst come up most), the rest ordinary words
    return { kind: "drill", built: true, drill: "weak", weak: drillPool(state.weak, { focus: cfg.drillFocus, only: drillWords() }), ratio: cfg.ratio, focus: cfg.drillFocus, opts };
  }
  // Esc: the same galley again (same seed, so the same words)
  function restart() {
    const s = test.source;
    newTest(s.kind === "practice" ? { ...s, words: shuffleSpread(s.words, mulberry32(randomSeed())) } : s);
  }
  // Tab: a fresh galley of the same kind (the next script in code mode)
  function fresh() {
    const s = plain(test.source);
    if (s.kind === "code") newTest({ kind: "code", idx: (s.idx + 1) % SNIPPETS.length });
    else if (s.kind === "quote") newTest(quoteSource(s.quote.id));
    else if (s.kind === "challenge" || s.kind === "daily" || s.kind === "dsurv") newTest({ kind: "normal" });
    else if (s.kind === "practice") newTest({ ...s, seed: undefined, words: shuffleSpread(s.words, mulberry32(randomSeed())) });
    else if (s.kind === "drill") newTest({ kind: "drill" });
    else if (s.kind === "duo") newTest(duoSource());
    else newTest({ ...s, seed: undefined });
  }
  function updateTag() {
    const s = test.source;
    const extra = [];
    if (test.sudden) extra.push("sudden death");
    if (test.survival) extra.push(`Survival · ${survivalLabel(test.opts.surv)} · <b id="survWords">${test.committed}</b> words${test.ghost != null ? ` · <span id="survToBest"></span>` : ""}`);
    if (test.flow) extra.push("flow: no clock, no end");
    if (test.marathon) extra.push(`${esc(distanceByChars(test.marathon.distance)?.name || "Marathon")} · ${test.marathon.distance.toLocaleString()} characters, a metre each · esc to drop out`);
    if (s.kind === "dsurv") {
      tag.hidden = false;
      tag.innerHTML = `<span>Daily survival · ${dayLabel(s.day)} · ${survivalLabel(test.opts.surv)} · your first attempt today counts · <b id="survWords">${test.committed}</b> words</span><button type="button" id="exitTag">Leave</button>`;
      $("#exitTag").onclick = () => newTest({ kind: "normal" });
      return;
    }
    if (s.kind === "challenge" || s.kind === "daily" || (s.kind === "code" && s.from)) {
      tag.hidden = false;
      const f = s.from;
      const vs = f ? ` · ${f.name ? esc(f.name) + "'s" : "their"} score ${score(f.wpm, f.acc).toFixed(1)} (${Math.round(f.wpm)} wpm, ${f.acc.toFixed(1)}%)` : "";
      const what = s.kind === "daily" ? `Daily galley · ${dayLabel(s.day)} · ${o2label(test.opts)} · your first attempt today counts`
        : s.kind === "code" ? `Challenge${f && f.name ? " from " + esc(f.name) : ""} · Python · ${esc(test.snippet.title)}${vs}`
        : `Challenge${f && f.name ? " from " + esc(f.name) : ""} · ${o2label(test.opts)}${vs}`;
      tag.innerHTML = `<span>${what}${extra.length ? " · " + extra.join(" · ") : ""}</span><button type="button" id="exitTag">Leave</button>`;
      $("#exitTag").onclick = () => newTest({ kind: "normal" });
      return;
    }
    if (s.kind === "quote") {
      tag.hidden = false;
      const q = test.quote, f = s.from;
      const from = [q.by, q.source].filter(Boolean).map(esc).join(", ") + (q.community && q.name ? ` · added by ${esc(q.name)}` : "");
      const vs = f ? ` · ${f.name ? esc(f.name) + "'s" : "their"} score ${score(f.wpm, f.acc).toFixed(1)} (${Math.round(f.wpm)} wpm, ${f.acc.toFixed(1)}%)` : "";
      const lead = f ? `Challenge${f.name ? " from " + esc(f.name) : ""} · quote` : notice ? esc(notice) + " · quote" : "Quote";
      notice = "";
      tag.innerHTML = `<span>${lead}${from ? ` · ${from}` : ""} · ${test.targets.length} words${vs}</span>${heartBtn(q, "favTag")}<button type="button" id="quotesTag">Quotes</button><button type="button" id="exitTag">Back to words</button>`;
      $("#favTag").onmousedown = (e) => e.preventDefault(); // keep typing focus
      $("#favTag").onclick = () => { favourite(q); updateTag(); focusInput(); };
      $("#quotesTag").onclick = () => { location.hash = "quotes"; };
      $("#exitTag").onclick = () => newTest({ kind: "normal" });
      return;
    }
    if (s.kind === "room") {
      tag.hidden = false;
      tag.innerHTML = `<span>Race ${s.round} · room ${esc(s.code)} · ${esc(settingsLabel(test.opts))}</span><button type="button" id="exitTag">Room page</button>`;
      $("#exitTag").onclick = () => { location.hash = "room=" + s.code; };
      return;
    }
    if (s.kind === "duo") {
      tag.hidden = false;
      const d = test.duo, r = RELAY.rules[d.rule];
      const how = d.rule === "time" ? `swap every ${d.turn}s${d.clean ? ", clean handoffs" : ", hard cuts"}` : d.rule === "words" ? `swap every ${d.turn} words` : r.blurb.toLowerCase();
      // the two names, editable right here (until the first key)
      tag.innerHTML = `<span class="duonames">${d.names.map((n, i) => `<input type="text" class="duoname p${i}" maxlength="16" value="${esc(n)}" aria-label="Player ${i + 1}'s name">`).join(`<span>⇄</span>`)}</span><span>${esc(r.label)}: ${esc(how)} · ${esc(o2label(test.opts))}</span>`;
      tag.querySelectorAll(".duoname").forEach((inp, i) => {
        const commit = () => {
          const v = inp.value.trim().slice(0, 16) || `Player ${i + 1}`; inp.value = v;
          if (v === cfg.duoNames[i]) return;
          cfg.duoNames = cfg.duoNames.map((x, j) => (j === i ? v : x)); saveSettings(cfg);
          if (test.duo && !test.duo.online) { test.duo.names = cfg.duoNames.slice(0, 2); drawHud(); }
        };
        inp.disabled = test.startT != null || !!test.duo.online;
        inp.onmousedown = (e) => e.stopPropagation();
        inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); commit(); focusInput(); } };
        inp.onblur = commit;
      });
      return;
    }
    if (s.kind === "drill") {
      tag.hidden = false;
      const gateBit = test.gate ? ` · gate ${test.gate}%` : "";
      if (s.drill === "slips") {
        tag.innerHTML = `<span>Slip drill · ${esc(SLIPS[s.slip].label)}: ${esc(s.about)}${s.seen ? ` · ${s.seen} in your last ${s.galleys} galleys` : ""}${gateBit}</span>`;
        return;
      }
      if (s.drill === "ladder") {
        const l = test.ladder;
        tag.innerHTML = l
          ? `<span>Clean ladder · <b>${l.left.length}</b> of ${l.left.length + l.retired.length} left · round ${l.round} · each goes after ${l.need} clean in a row${gateBit}</span>`
          : `<span>Clean ladder · needs at least 3 weak ${s.focus === "both" ? "" : esc(DRILL_FOCUS[s.focus]) + " "}words${s.from && s.from !== "10k" ? ` from the ${esc(LISTS[s.from].label.toLowerCase())}` : ""} to climb; you have ${s.words.length}. Here are ordinary words meanwhile.</span>`;
        return;
      }
      if (s.drill === "sprint") {
        tag.innerHTML = `<span>Sprint intervals · ${s.rounds} rounds of ${s.len} words easy, then ${s.len} flat out. The tinted words are the sprints${s.pacer ? `; in the easy stretches, keep level with the pacer at ${s.pace} wpm` : ""}.</span>`;
        return;
      }
      const n = s.weak.length;
      tag.innerHTML = n >= 3
        ? `<span>Drill · your ${n} worst ${esc(DRILL_FOCUS[s.focus] || DRILL_FOCUS.both)}, about ${Math.round(s.ratio * 100)}% of the galley${extra.length ? " · " + extra.join(" · ") : ""}</span>`
        : `<span>Drill · ${n ? "only " + n + " weak " + (n === 1 ? "word" : "words") : "no weak words"} ${s.focus === "both" ? "" : "of that kind "}yet, so this is ${n ? "mostly " : ""}ordinary words. Play a few galleys and your ${esc(DRILL_FOCUS[s.focus] || DRILL_FOCUS.both)} will fill it.</span>`;
      return;
    }
    if (s.kind === "normal") {
      tag.hidden = !extra.length && !notice;
      tag.innerHTML = `<span>${[notice, ...extra].filter(Boolean).join(" · ")}</span>`;
      notice = "";
      return;
    }
    tag.hidden = false;
    tag.innerHTML = s.kind === "code"
      ? `<span>Python · ${esc(test.snippet.title)} · script ${s.idx + 1} of ${SNIPPETS.length}</span><button type="button" id="exitTag">Back to words</button>`
      : `<span>${esc(s.label)}</span><button type="button" id="exitTag">Exit practice</button>`;
    $("#exitTag").onclick = () => newTest({ kind: "normal" });
  }
  // The progress line along the paper: time left (timed), how far through (words), or how close
  // to your best run (survival). Coloured by pace against your best, when there is one.
  function updatePace() {
    const el = $("#pace"); if (!el) return;
    let frac = null, pace = null;
    if (test.code || test.quote || test.flow || test.source.kind === "practice") frac = null;
    else if (test.survival) {
      if (test.ghost) { frac = Math.min(1, test.committed / (test.ghost + 1)); pace = test.beatGhost ? "ahead" : null; }
    } else if (test.limit) frac = test.startT == null ? 1 : Math.max(0, 1 - elapsed() / test.limit);
    else if (test.marathon) frac = groundNow() / test.marathon.distance;
    else if (!test.infinite) frac = test.committed / test.targets.length;
    if (frac == null) { el.hidden = true; return; }
    el.hidden = false;
    if (!test.survival && test.paceBest != null && test.startT != null) {
      // live score: correct words (and their spaces) per minute, times accuracy squared
      const secs = Math.max(elapsed(), 0.001);
      let chars = 0;
      for (let w = 0; w < test.committed; w++) if (test.typed[w] === test.targets[w]) chars += test.targets[w].length + 1;
      pace = paceVsBest({ wpm: chars / 5 / (secs / 60), acc: test.total ? (test.okKeys / test.total) * 100 : 100, best: test.paceBest, secs, words: test.committed });
    }
    el.firstChild.style.transform = `scaleX(${frac})`;
    el.dataset.pace = (test.blind && !test.ended ? "" : pace) || "";
    el.title = pace === "ahead" ? "On course to beat your best" : pace === "behind" ? "Behind your best" : pace === "even" ? "Level with your best" : "";
  }
  function updateLive() {
    updatePace(); sprintTick();
    if (test.race) sendRun();
    const acc = test.total ? (test.okKeys / test.total) * 100 : 100;
    const dark = test.blind && !test.ended; // Blind: no accuracy, no streak, until the reveal
    liveAcc.textContent = dark ? "?" : (acc === 100 ? "100" : acc.toFixed(1)) + "%";
    liveAcc.className = acc < 95 && !dark ? "dip" : "";
    liveStreak.textContent = dark ? "?" : test.streak;
    if (test.mods.length || test.sudden || test.duo) drawHud();
    liveProg.classList.remove("dip");
    const clock = (s) => (s >= 60 ? `${Math.floor(s / 60)}:${pad(s % 60)}` : s);
    if (test.survival) {
      progLabel.textContent = "Lives";
      const max = test.opts.surv.lives;
      liveProg.textContent = max > 5 ? `${test.lives}/${max}` : "●".repeat(test.lives) + "○".repeat(max - test.lives);
      liveProg.classList.toggle("dip", test.lives === 1 && max > 1);
      const sw = $("#survWords"); if (sw) sw.textContent = test.committed;
      const tb = $("#survToBest");
      if (tb) { const left = test.ghost - test.committed + 1; tb.textContent = test.beatGhost ? "past your best" : left <= 20 ? `${left} to beat your best` : `best ${test.ghost}`; tb.classList.toggle("close", !test.beatGhost && left <= 20); }
    } else if (test.marathon) {
      progLabel.textContent = "Distance";
      liveProg.textContent = `${fmtKm(groundNow())} / ${fmtKm(test.marathon.distance)}`;
    } else if (test.flow) {
      progLabel.textContent = "Time";
      liveProg.textContent = clock(Math.floor(elapsed()));
    } else if (test.infinite) {
      progLabel.textContent = "Seconds left";
      liveProg.textContent = clock(test.startT == null ? test.limit : Math.max(0, Math.ceil(test.limit - elapsed())));
    } else if (test.ladder) {
      progLabel.textContent = "Left";
      liveProg.textContent = `${test.ladder.left.length}/${test.ladder.left.length + test.ladder.retired.length}`;
    } else {
      progLabel.textContent = test.code ? "Lines" : "Words";
      liveProg.textContent = `${test.cur}/${test.targets.length}`;
    }
    // live wpm: words typed right so far, over the time so far (the finish uses the full count)
    const secs = elapsed();
    const wpm = test.startT != null && secs >= 2 ? Math.round(test.okChars / 5 / (secs / 60)) : null;
    liveWpm.textContent = wpm ?? "–";
    // the same, written on the paper beside the pencil, where your eyes already are
    const ps = $("#paperStat");
    if (ps) {
      ps.hidden = cfg.paperStats === "off";
      const st = test.sprint?.st;
      const main = test.survival ? `${test.committed} words` : st ? `${st.kind === "sprint" ? "flat out" : "easy"} · ${st.left} ${st.left === 1 ? "word" : "words"}` : liveProg.textContent;
      ps.firstChild.classList.toggle("sprint", st?.kind === "sprint");
      const late = test.limit && test.startT != null && test.limit - secs <= 5;
      ps.firstChild.textContent = main; ps.firstChild.classList.toggle("late", !!late);
      ps.lastChild.textContent = cfg.paperStats === "both" ? (wpm == null ? "" : `${wpm} wpm`) : "";
    }
  }

  /* ---------- rendering ---------- */
  // Long galleys (thousands of words) are laid out a stretch at a time: AHEAD words beyond the
  // caret at most, and in the galley strip the words well behind it are folded into one empty spacer
  // of the same width, so the page has the same few hundred words to paint at word 10 or word 8,000.
  function renderFrom(i, upto = Infinity) {
    const frag = document.createDocumentFragment();
    for (const end = Math.min(test.targets.length, upto); i < end; i++) {
      const el = document.createElement("span"); el.className = "w";
      let region = test.survival ? regionStart(i) : null;
      if (test.marathon) {
        const off = test.marathon.off;
        off[i] = i ? off[i - 1] + test.targets[i - 1].length + 1 : 0;
        region = markerAt(i, off, test.marathon.distance);
      }
      if (region) el.classList.add("rstart");
      if (test.ghost != null && i === test.ghost) el.classList.add("ghost");
      for (const ch of test.targets[i]) { const s = document.createElement("span"); s.className = "l"; s.textContent = ch; el.appendChild(s); }
      // the labels live on the first letter (see styles.css)
      if (region) el.firstChild.dataset.region = region;
      // sprints: the flat-out stretches are tinted, and each stretch is labelled where it starts
      if (test.sprint) {
        const st = stretchOf(i, test.sprint.len);
        if (st.kind === "sprint") el.classList.add("sp");
        if (st.first) { el.classList.add("rstart", st.kind === "sprint" ? "sp-go" : "sp-ease"); el.firstChild.dataset.region = st.kind === "sprint" ? `flat out · ${test.sprint.len}` : i ? "easy" : `easy · ${test.sprint.len}`; }
      }
      if (test.ghost != null && i === test.ghost) el.firstChild.dataset.ghost = `your best · ${test.ghost}`;
      wordEls[i] = el; frag.appendChild(el);
    }
    track.appendChild(frag);
    test.rendered = Math.max(test.rendered || 0, i);
  }
  function renderAhead() {
    if (test.code || test.rendered >= test.targets.length || test.rendered - test.cur > AHEAD / 2) return;
    renderFrom(test.rendered, test.cur + AHEAD); measure();
  }
  function trimBehind() {
    if (test.layout !== "galley" || test.code) return;
    const keep = test.cur - 40;
    if (keep - test.first < 80 || !wordEls[keep]) return;
    const left = wordEls[keep].offsetLeft;
    let spacer = track.querySelector(":scope > .spacer");
    if (!spacer) { spacer = document.createElement("span"); spacer.className = "spacer"; spacer.setAttribute("aria-hidden", "true"); track.prepend(spacer); }
    for (let i = test.first; i < keep; i++) wordEls[i]?.remove();
    spacer.style.width = Math.max(0, left - spacer.offsetLeft) + "px"; // the words after it stay exactly where they were
    test.first = keep;
  }
  // Code: one script line per screen line, with line numbers. Blank lines are shown but skipped.
  function renderCode() {
    const frag = document.createDocumentFragment();
    let ti = 0; test.tok = [];
    for (const ln of test.lines) {
      const row = document.createElement("div"); row.className = "cl";
      const n = document.createElement("span"); n.className = "ln"; n.textContent = ln.n; row.appendChild(n);
      if (!ln.blank) {
        if (ln.indent) { const s = document.createElement("span"); s.className = "ind"; s.textContent = " ".repeat(ln.indent); row.appendChild(s); }
        const w = document.createElement("span"); w.className = "w";
        [...ln.target].forEach((ch, p) => { const s = document.createElement("span"); s.className = "l" + (ln.tokens[p] ? " " + ln.tokens[p] : ""); s.textContent = ch; w.appendChild(s); });
        row.appendChild(w); wordEls[ti] = w; test.tok[ti] = ln.tokens; ti++;
      }
      frag.appendChild(row);
    }
    track.appendChild(frag);
  }
  // Layout is read only here, in one batch, when layout really changes. Keystrokes never read layout.
  // Letters are positioned, so their offsets are relative to the track in every layout.
  function measure() {
    center = tape.clientWidth / 2;
    cache = [];
    for (let i = test.first; i < wordEls.length; i++) {
      cache[i] = [...wordEls[i].children].map((s) => ({ l: s.offsetLeft, t: s.offsetTop, w: s.offsetWidth, h: s.offsetHeight }));
    }
  }
  function move(el, tf, instant) {
    if (instant) { el.style.transition = "none"; el.style.transform = tf; void el.offsetWidth; el.style.transition = ""; }
    else el.style.transform = tf;
  }
  function lookahead() {
    const fog = test.fog && !test.ended; // Fog: two words ahead, and the ones behind fade too
    const n = test.code || test.ended ? Infinity : fog ? 2 : cfg.lookahead === "all" ? Infinity : +cfg.lookahead;
    if (n === Infinity && !test.faded) return;
    test.faded = n !== Infinity;
    const to = n === Infinity ? wordEls.length - 1 : Math.min(wordEls.length - 1, test.cur + n + 80);
    for (let i = n === Infinity ? 0 : Math.max(0, test.cur - (fog ? 40 : 2)); i <= to; i++) wordEls[i]?.classList.toggle("far", i > test.cur + n || (fog && i < test.cur));
  }
  function placeCaret(instant) {
    lookahead();
    // Hidden: the word you've reached fades out, letters you haven't typed first
    if (test.hidden && test.startT != null && !test.ended) wordEls[test.cur]?.classList.add("hid");
    const L = cache[test.cur]; if (!L || !L.length) return;
    const p = test.typed[test.cur].length, last = L[L.length - 1], at = p < L.length ? L[p] : null;
    const x = at ? at.l : last.l + last.w;
    if (test.layout === "galley") move(track, `translateX(${center - x}px)`, instant); // the pencil stays, the galley slides
    else {
      const ref = at || last, ph = FS.page[cfg.size] * 1.15;
      move(pencil, `translate(${x}px,${ref.t + ref.h / 2 - ph / 2}px)`, instant);
    }
  }
  // Page layout: once you reach the third line, the top line is lifted off.
  function maybeShift() {
    renderAhead(); trimBehind();
    if (test.layout !== "page" || test.code) return;
    const top = (w) => cache[w][0].t;
    const tops = [...new Set(cache.slice(test.first).filter(Boolean).map((c) => c[0].t))].sort((a, b) => a - b);
    if (tops.indexOf(top(test.cur)) < Math.min(2, cfg.lines - 1)) return;
    let i = test.first;
    while (i < test.cur && top(i) === tops[0]) { wordEls[i].remove(); i++; }
    test.first = i; measure();
  }
  function ensureMore() {
    if (!test.infinite || test.cur < test.targets.length - 30) return;
    const start = test.targets.length;
    if (test.survival && start >= SURVIVAL.maxWords) return;
    if (test.fixedEnd) return;
    // flow: a stored galley can only hold so much, so the last batch is the last
    if (test.flow && start + 50 >= MAX_GALLEY_WORDS) test.fixedEnd = true;
    let add = test.survival ? nextBatch(test.targets, { rand: test.rand, punct: test.opts.punct, nums: test.opts.nums }) : test.gen(50);
    if (test.marathon) {
      const m = test.marathon, c = toTheLine(add, m, m.distance);
      add = c.words; m.covered = c.covered; m.n = c.n; m.done = c.done;
      if (c.done) test.fixedEnd = true;
    }
    if (!add.length) return;
    test.targets.push(...add); test.typed.push(...add.map(() => "")); test.werr.push(...add.map(() => 0));
    renderFrom(test.rendered); measure();
  }
  function setLetter(w, p, cls, shown, fix) {
    const s = wordEls[w].children[p], tk = test.tok && test.tok[w] ? test.tok[w][p] : "";
    s.className = "l" + (tk ? " " + tk : "") + (cls ? " " + cls : "");
    s.textContent = shown;
    // Blind shows the right letter in place of a wrong one, until the reveal
    if (fix) s.dataset.exp = fix; else delete s.dataset.exp;
    if (fix) { const i = document.createElement("i"); i.className = "fix"; i.textContent = fix; s.appendChild(i); }
  }
  function flash(el, cls) { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); setTimeout(() => el.classList.remove(cls), 220); }

  /* ---------- friend rooms ---------- */
  // One room at a time. The room page is #room (or #room=CODE); a race runs in the ordinary
  // typing view as a galley of kind "room", started for everyone by the host at the same moment.
  // Rules of a race: core/room.js. Database: storage/rooms.js (or the fake one in uitest builds).
  let room = null;          // { code, api, data, unsub }
  let roomBusy = false, roomError = "", hostTimer = null;
  const ROOM_KEY = "retype-room";
  const myUid = () => user?.uid || null;
  const myName = () => cleanName(boardName) || defaultName(user);
  const roomLink = (code) => `${location.origin}${location.pathname}#room=${code}`;
  function drawRoom() {
    if (!location.hash.startsWith("#room")) return;
    renderRoom(statsView, {
      enabled: accountsEnabled && !!cloud?.rooms, signedIn: !!user, me: myUid(), busy: roomBusy, error: roomError,
      room: room?.data ? { code: room.code, data: roomView(room.data) } : null, link: room ? roomLink(room.code) : "",
      onGhosts: () => startRound({ ghosts: true }),
      lobby: lobbyCounts, serverNow: () => room?.api.serverNow() ?? Date.now(), onQuick: quickRace,
      onSignIn: signIn, onCreate: makeRoom, onJoin: (raw) => { const c = readCode(raw); if (c) location.hash = "room=" + c; else { roomError = "That doesn't look like a room code: 5 letters and numbers."; drawRoom(); } },
      onLeave: async () => { await leaveRoom(); if (location.hash === "#room") drawRoom(); else location.hash = "room"; },
      onStart: startRound, onEnd: () => room.api.update(room.code, { state: "done" }),
      onSettings: (st) => room.api.update(room.code, { settings: roomSettings(st) }).catch((e) => console.warn("Couldn't change the room", e)),
      onBack: () => { location.hash = ""; }
    });
  }
  async function enterRoom(code, how) {
    if (!user || !cloud?.rooms) return;
    roomBusy = true; roomError = ""; drawRoom();
    try {
      if (room && room.code !== code) await leaveRoom();
      const api = await cloud.rooms();
      const out = await how(api);
      if (out.error) { roomError = out.error; return false; }
      room = { code, api, data: null, unsub: null };
      try { sessionStorage.setItem(ROOM_KEY, code); } catch { /* fine */ }
      room.unsub = api.watch(code, onRoomData);
      clearInterval(hostTimer); hostTimer = setInterval(hostDuties, 1000);
      renderNavs();
      return true;
    } catch (e) {
      console.warn("Room trouble", e);
      roomError = `Couldn't reach the room (${String(e?.code || e?.message || e).slice(0, 120)}). Check your connection and try again.`;
      return false;
    } finally { roomBusy = false; drawRoom(); }
  }
  async function makeRoom() {
    const settings = roomSettings({ mode: cfg.mode === "time" ? "time" : "words", length: cfg.mode === "time" ? cfg.time : cfg.words, list: cfg.list, punct: cfg.punct, nums: cfg.nums });
    for (let i = 0; i < 4; i++) {
      const code = newCode();
      const ok = await enterRoom(code, (api) => api.create(code, { uid: myUid(), name: myName(), settings }));
      if (ok) { location.hash = "room=" + code; return; }
      if (roomError !== "taken") return;
    }
    roomError = "Couldn't find a free code. Try again."; drawRoom();
  }
  async function joinRoom(code) {
    const ok = await enterRoom(code, (api) => api.join(code, { uid: myUid(), name: myName() }));
    if (!ok && location.hash !== "#room") history.replaceState(null, "", "#room");
    else if (ok && location.hash === "#room") history.replaceState(null, "", "#room=" + code);
  }
  function resumeRoom() {
    let code = readCode(location.hash.startsWith("#room=") ? location.hash.slice(6) : "");
    try { code ||= sessionStorage.getItem(ROOM_KEY); } catch { /* fine */ }
    if (code && !room && !roomBusy) joinRoom(code);
  }
  async function leaveRoom() {
    if (!room) return;
    const r = room; room = null;
    clearInterval(hostTimer); hostTimer = null;
    if (r.data?.public && r.data.host === myUid()) {
      const n = Object.entries(r.data.players || {}).filter(([uid, p]) => p.online && uid !== myUid()).length;
      r.api.list(r.code, n ? { ...lobbyEntry(r.data, 0), n } : null).catch(() => {});
    }
    r.unsub?.();
    try { sessionStorage.removeItem(ROOM_KEY); } catch { /* fine */ }
    await r.api.leave(r.code, myUid()).catch(() => {});
    if (test?.race && !test.ended) newTest({ kind: "normal" });
    renderNavs();
  }
  function onRoomData(data) {
    if (!room) return;
    if (!data) {
      const code = room.code;
      leaveRoom(); roomError = `Room ${code} has closed.`; drawRoom(); return;
    }
    room.data = data;
    const me = myUid();
    // the host has gone: the longest-standing player still here takes over
    if (data.host !== me && nextHost(data) === me) room.api.update(room.code, { host: me }).catch(() => {});
    // a new race for us: everyone's galley opens at startAt
    if (data.state === "race" && data.entrants?.[me] && room.raced !== data.round && !roundOver(data, room.api.serverNow())) {
      room.raced = data.round;
      newTest({ kind: "room", code: room.code, round: data.round, seed: data.seed, startAt: data.startAt, opts: raceOpts(data.settings), ...(data.settings.mode === "quote" && data.quote ? { quote: data.quote } : {}), ...duoFor(data, me) });
      if (location.hash) location.hash = "";
    }
    if (test?.race && test.race.code === room.code && test.race.round === data.round) {
      // your partner has gone: every turn is yours now
      const d = test.duo;
      if (d?.online && !d.solo && !test.ended && d.online.team.some((u) => u !== me && data.players?.[u] && !data.players[u].online)) {
        d.solo = true; d.partnerLeft = true; d.active = d.seat; stage.dataset.player = String(d.seat); stage.classList.remove("baton");
        hud(`${esc(d.names[1 - d.seat])} has left: every turn is yours now`);
      }
      if (data.state === "done" && !test.ended && test.startT != null) finish();
      else if (!test.ended) drawRivals();
      else drawRaceResults();
    }
    drawRoom();
  }
  // Once a second, in a room. The host calls the race when it's over (everyone finished or gone,
  // or the clock ran out); in a public room it also keeps the lobby entry current, starts the next
  // race on its own once there are two players, and moves a lone player to a busier room.
  function hostDuties() {
    const d = room?.data; if (!d) return;
    const t = room.api.serverNow(), el = $("#autoIn");
    if (test?.race && test.ended && d.ghosts) drawRaceResults(); // ghosts still running after you finished
    if (d.ghosts && location.hash.startsWith("#room")) drawRoom();
    if (el && d.autoAt) el.textContent = Math.max(0, Math.ceil((d.autoAt - t) / 1000));
    if (d.host !== myUid()) return;
    if (d.state === "race" && roundOver(roomView(d), t)) { room.api.update(room.code, { state: "done" }).catch(() => {}); return; }
    if (!d.public) return;
    const entry = lobbyEntry(d, 0), key = `${entry.mode} ${entry.n} ${entry.state}`;
    if (key !== room.listed || t - (room.listedAt || 0) > 10 * 60e3) {
      room.listed = key; room.listedAt = t;
      room.api.list(room.code, entry.n ? entry : null).catch(() => {});
    }
    if (d.state === "race" || room.starting) return;
    if (entry.n >= 2) {
      if (!d.autoAt) room.api.update(room.code, { autoAt: Math.round(t + ROOM.autoStartMs) }).catch(() => {});
      else if (t >= d.autoAt) startRound();
    } else {
      // on your own in a new room: a short wait for real players, then ghosts of real players' runs
      if (d.state === "lobby" && !room.ghosted) {
        if (!d.autoAt) room.api.update(room.code, { autoAt: Math.round(t + GHOSTS.waitMs) }).catch(() => {});
        else if (t >= d.autoAt) { room.ghosted = true; startRound({ ghosts: true }); }
      } else if (d.autoAt) room.api.update(room.code, { autoAt: null }).catch(() => {});
      // if someone else opened a room of this kind at the same moment, join up
      if (t - (room.hopAt || 0) > 4000) { room.hopAt = t; hop(d); }
    }
  }
  async function hop(d) {
    const lobby = await room.api.lobby().catch(() => ({}));
    if (!room || room.data !== d) return;
    delete lobby[room.code];
    const other = pickOpenRoom(lobby, d.settings.mode, room.api.serverNow());
    // the room with the lower code stays put, so two lone players don't swap places
    if (other && (lobby[other].n > 1 || other < room.code)) { location.hash = "room=" + other; }
  }
  // Quick race: the fullest public room of this kind with space, or a new one.
  async function quickRace(mode) {
    if (!user) { signIn(); return; }
    if (!cloud?.rooms || roomBusy) return;
    roomBusy = true; roomError = ""; drawRoom();
    let code = null;
    try {
      const api = await cloud.rooms();
      code = pickOpenRoom(await api.lobby(), mode, api.serverNow());
    } catch (e) { console.warn("Couldn't read the lobby", e); }
    roomBusy = false;
    if (code && code !== room?.code) { location.hash = "room=" + code; return; }
    for (let i = 0; i < 4; i++) {
      const c = newCode();
      const ok = await enterRoom(c, (api) => api.create(c, { uid: myUid(), name: myName(), settings: QUICK[mode], open: true }));
      if (ok) { location.hash = "room=" + c; return; }
      if (roomError !== "taken") return;
    }
  }
  // How many are waiting in public rooms of each kind, for the race page.
  let lobbyCounts = null, lobbyAt = 0;
  async function loadLobbyCounts() {
    if (!user || !cloud?.rooms || Date.now() - lobbyAt < 5000) return;
    lobbyAt = Date.now();
    try {
      const api = await cloud.rooms(), lobby = await api.lobby(), t = api.serverNow();
      lobbyCounts = {};
      for (const e of Object.values(lobby)) if (e.n > 0 && t - e.at < ROOM.lobbyFreshMs) lobbyCounts[e.mode] = (lobbyCounts[e.mode] || 0) + e.n;
      if (!room) drawRoom();
    } catch { /* fine: no counts */ }
  }
  // The room with this round's ghosts racing in it, as of now (see core/racers.js).
  const ghostTracks = new Map(); let ghostKey = "";
  function roomView(d) {
    if (!d?.ghosts || !room) return d;
    const key = `${room.code}:${d.round}`;
    if (key !== ghostKey) { ghostTracks.clear(); ghostKey = key; }
    const s = d.settings, mine = test?.race && test.race.code === room.code && test.race.round === d.round;
    if (mine) syncStarts();
    const total = s.mode === "time" || s.mode === "survival" ? Infinity : mine ? test.starts[test.targets.length] - 1 : (s.mode === "quote" ? 100 : s.length * 6);
    return withGhosts(d, room.api.serverNow() - d.startAt, ghostTracks, { mode: s.mode, total, limitMs: s.mode === "time" ? s.length * 1000 : Infinity });
  }
  // About how fast you type, to pick ghosts you can race: your recent word and time galleys.
  function myPace() {
    const rs = state.recent.filter((r) => (r.mode === "words" || r.mode === "time") && r.wpm > 0).slice(0, 10);
    return rs.length ? rs.reduce((a, r) => a + r.wpm, 0) / rs.length : 40;
  }
  async function startRound({ ghosts: withG = false } = {}) {
    const d = room?.data;
    if (!d || d.host !== myUid() || room.starting || (d.state === "race" && !roundOver(roomView(d), room.api.serverNow()))) return;
    const entrants = Object.fromEntries(Object.entries(d.players || {}).filter(([, p]) => p.online).map(([uid]) => [uid, true]));
    // a quote race: this browser picks one everyone can have (the library or approved shared ones, never your private quotes)
    let quote = null;
    if (d.settings.mode === "quote") {
      const q = pickQuote({ mine: [], community: community.list, favs: new Set() }, { from: "all", len: d.settings.quoteLen, source: null, clean: true, favs: false }, mulberry32(randomSeed()), d.quote?.id).quote;
      quote = { id: q.id, text: q.text, by: q.by || "", source: q.source || "" };
    }
    room.starting = true;
    // ghosts: real players' recent runs of this kind, near your speed, topped up with house ghosts
    let ghosts = null;
    if (withG) {
      const pool = cloud?.ghostPool ? await cloud.ghostPool(d.settings.mode).catch(() => []) : [];
      ghosts = raceGhosts({ pool, mode: d.settings.mode, me: myUid(), wpm: myPace(), rand: mulberry32(randomSeed()) });
    }
    // duos: pair everyone up in joining order, a team of one for whoever's left over (no ghosts in duos)
    const round = (d.round || 0) + 1;
    const duo = d.settings.relay && d.settings.relay !== "off";
    if (duo) ghosts = null;
    const teams = duo ? { [`teams/${round}`]: pairUp(playerList(d).filter((p) => entrants[p.uid]).map((p) => p.uid)) } : {};
    await room.api.update(room.code, { round, seed: randomSeed(), startAt: Math.round(room.api.serverNow() + ROOM.countdownMs), state: "race", entrants, quote, ghosts, autoAt: null, ...teams })
      .catch((e) => { roomError = "Couldn't start the race."; console.warn(e); drawRoom(); })
      .finally(() => { if (room) room.starting = false; });
  }

  // In a duos room: your team, your seat and your partner's name, for the galley
  function duoFor(data, me) {
    const rule = data.settings?.relay;
    if (!rule || rule === "off") return {};
    const seat = seatOf(data.teams?.[data.round], me);
    if (!seat) return {};
    const name = (u) => cleanName(data.players?.[u]?.name || "") || "Someone";
    const names = seat.team.length > 1 ? seat.team.map(name) : [name(me), "nobody"];
    return { duo: { rule, turn: data.settings.turn || 10, names, seat: seat.seat, solo: seat.team.length < 2, online: { code: room.code, round: data.round, tid: seat.tid, seat: seat.seat, team: seat.team } } };
  }

  // places: by team in a duos round, by player otherwise
  const standings = (view, round, me) => (view?.teams?.[round] ? teamStandings(view, round, me) : soloStandings(view, round, me));

  /* the race itself, in the typing view */
  const lanes = $("#lanes"), countdown = document.createElement("div");
  countdown.className = "countdown"; countdown.setAttribute("aria-live", "assertive");
  let rivalEls = new Map();
  function setUpRace(source) {
    const startPerf = now() + (source.startAt - room.api.serverNow());
    test.race = { code: source.code, round: source.round, startPerf, goTimer: null, cdTimer: null, sent: 0, sendTimer: null };
    document.body.classList.add("racing");
    rivalEls = new Map();
    stage.appendChild(countdown); countdown.hidden = false;
    const tick = () => {
      const left = test.race.startPerf - now();
      if (left <= 0) { go(); return; }
      countdown.textContent = Math.ceil(left / 1000);
      test.race.cdTimer = setTimeout(tick, Math.min(100, left));
    };
    tick();
    lanes.hidden = false;
    drawRivals();
    // ghosts move between room updates, so redraw them on a timer
    if (room?.data?.ghosts) test.race.ghostTick = setInterval(() => { if (!test.ended && test.startT != null) drawRivals(); }, 120);
  }
  function go() {
    if (!test.race || test.startT != null) return;
    test.startT = test.race.startPerf; // everyone's clock starts together, typing or not
    countdown.textContent = "Go"; setTimeout(() => { countdown.hidden = true; }, 500);
    if (test.infinite) ticker = setInterval(() => { updateLive(); if (test.limit && elapsed() >= test.limit) finish(); if (test.survival) checkFloor(); }, 100);
    if (test.duo) { clearInterval(modTimer); modTimer = setInterval(modTick, 40); syncTurn(now()); }
    pencil.classList.remove("idle");
    sendRun();
    focusInput();
  }
  function stopRace() {
    stopRelay();
    if (test?.race) { clearTimeout(test.race.cdTimer); clearTimeout(test.race.goTimer); clearTimeout(test.race.sendTimer); clearInterval(test.race.ghostTick); }
    countdown.hidden = true; lanes.hidden = true; document.body.classList.remove("racing");
    for (const el of rivalEls.values()) el.remove();
    rivalEls = new Map();
  }
  // What we tell the room: at most five times a second while typing, and once at the end.
  function liveNumbers() {
    const secs = Math.max(elapsed(), 0.001);
    let chars = 0;
    for (let w = 0; w < test.committed; w++) if (test.typed[w] === test.targets[w]) chars += test.targets[w].length + 1;
    return { wpm: chars / 5 / (secs / 60), acc: test.total ? (test.okKeys / test.total) * 100 : 100, secs };
  }
  function sendRun(fin = null) {
    const rc = test.race; if (!rc || !room || rc.code !== room.code || test.startT == null) return;
    if (!fin) {
      if (test.ended) return;
      const wait = rc.sent + 200 - now();
      if (wait > 0) { if (!rc.sendTimer) rc.sendTimer = setTimeout(() => { rc.sendTimer = null; sendRun(); }, wait); return; }
    }
    rc.sent = now();
    const n = fin ? { wpm: fin.r.wpm, acc: fin.r.acc, secs: fin.secs } : liveNumbers();
    // a word race counts as finished only if you got to the end; a timed one when the clock does
    // (survival: done means out of lives, or off the end of the roll)
    const done = !!fin && (test.survival || (test.opts.mode === "time" ? !test.died : test.committed >= test.targets.length));
    const run = runReport({ chars: myChars(), words: test.committed, wpm: n.wpm, acc: n.acc, done, secs: n.secs, lives: test.survival ? test.lives : null, at: Math.round(room.api.serverNow()) });
    room.api.report(rc.code, rc.round, myUid(), run).catch((e) => console.warn("Couldn't send progress", e));
    if (!fin) drawLanes(run);
  }
  // Everyone else as a named caret on your galley, and as lanes above it.
  function drawRivals() {
    const d = roomView(room?.data); if (!d || !test.race) return;
    const runs = d.runs?.[test.race.round] || {}, me = myUid();
    // duos: not your partner (they're on your galley), and one caret per other team
    const teams = d.teams?.[test.race.round], mine = teams ? seatOf(teams, me)?.team || [me] : [me];
    const lead = teams ? new Set(Object.values(teams).filter((t) => !t.includes(me)).map((t) => t.reduce((a, b) => ((runs[b]?.c || 0) > (runs[a]?.c || 0) ? b : a)))) : null;
    let far = 0;
    for (const uid of Object.keys(d.entrants || {})) {
      if (mine.includes(uid) || (lead && !lead.has(uid))) { rivalEls.get(uid)?.remove(); rivalEls.delete(uid); continue; }
      const run = runs[uid] || { c: 0 };
      far = Math.max(far, run.c);
      let el = rivalEls.get(uid);
      if (!el) { el = document.createElement("div"); el.className = "ghosty rival"; el.setAttribute("aria-hidden", "true"); rivalEls.set(uid, el); }
      if (el.parentNode !== track) track.appendChild(el);
      // short names, on staggered rows, so carets bunched together stay readable
      el.dataset.who = (teams ? (Object.values(teams).find((t) => t.includes(uid)) || [uid]).map((u) => d.players?.[u]?.name || "Someone").join(" & ") : (d.players?.[uid]?.name || "Someone")).replace(/ · ghost$/, "").replace(/^(the|a) /i, "").slice(0, 14);
      el.style.setProperty("--row", String(rivalEls.size > 1 ? [...rivalEls.keys()].indexOf(uid) % 3 : 0));
      el.classList.toggle("done", !!run.done);
      el.classList.toggle("gone", !d.players?.[uid]?.online);
      el.classList.toggle("isghost", !!d.players?.[uid]?.ghost);
      growTo(far);
      caretAt(el, run.c);
    }
    drawLanes();
  }
  // a timed race: make sure the words reach as far as the quickest racer (same seed, same words)
  function growTo(chars) {
    if (!test.infinite) return;
    syncStarts();
    let grew = false;
    while (test.starts[test.targets.length] < chars + 60) {
      const start = test.targets.length;
      const add = test.survival ? nextBatch(test.targets, { rand: test.rand, punct: test.opts.punct, nums: test.opts.nums }) : test.gen(50);
      if (!add.length) break;
      test.targets.push(...add); test.typed.push(...add.map(() => "")); test.werr.push(...add.map(() => 0));
      renderFrom(start); syncStarts(); grew = true;
    }
    if (grew) measure();
  }
  function drawLanes(mine = null) {
    const d = roomView(room?.data); if (!d || !test.race || lanes.hidden) return;
    const me = myUid(), round = test.race.round;
    const local = mine || (test.startT != null ? runReport({ chars: myChars(), words: test.committed, ...liveNumbers(), lives: test.survival ? test.lives : null, at: 0 }) : null);
    const view = local ? { ...d, runs: { ...d.runs, [round]: { ...(d.runs?.[round] || {}), [me]: { ...(d.runs?.[round]?.[me] || {}), ...local, done: d.runs?.[round]?.[me]?.done || false } } } } : d;
    const rows = standings(view, round, me);
    const total = test.infinite ? 0 : test.starts[test.targets.length] - 1;
    lanes.innerHTML = `<div class="wrap"><div class="lanehead">Race ${round} · room ${esc(test.race.code)} · ${esc(settingsLabel(d.settings))}</div>${lanesHtml(rows, d.settings, total)}</div>`;
  }
  // The top three on a front page, winner in the middle
  function podiumHtml(rows, settings) {
    const [a, b, c] = rows, surv = settings.mode === "survival";
    const what = (r) => (surv ? `${r.w} words` : `${(r.score ?? 0).toFixed(1)}`);
    const step = (r, n, cls) => r ? `<div class="pstep ${cls}${r.me ? " me" : ""}"><div class="pname">${esc(r.name)}</div><div class="pwhat">${what(r)}</div><div class="pblock">${n}</div></div>` : "";
    return `<div class="podium"><div class="pmast">The race page · ${esc(a.name)} takes it</div><div class="psteps">${step(b, 2, "p2")}${step(a, 1, "p1")}${step(c, 3, "p3")}</div></div>`;
  }
  // After you finish: the standings as they come in, and where you placed once everyone's done.
  function drawRaceResults() {
    const d = roomView(room?.data); if (!d || !test.race) return;
    const rows = standings(d, test.race.round, myUid());
    const box = $("#raceTable");
    if (box) box.innerHTML = standingsTable(rows, d.settings, { live: d.state === "race" && d.round === test.race.round }) + `<div class="sub">${d.settings.mode === "survival" ? "Last one standing wins; the rest go by words survived." : "Placed by score (wpm × accuracy²); ties go to the quicker finish."}</div>`;
    const badge = $("#racePlace"); if (!badge) return;
    const mine = rows.find((r) => r.me);
    const waiting = rows.filter((r) => !r.done && r.online && r.c >= 0 && (r.uids || [r.uid]).some((u) => d.entrants?.[u])).length;
    const over = d.round !== test.race.round || d.state === "done" || !waiting;
    if (!over) { badge.textContent = `Waiting for ${waiting} more…`; return; }
    badge.textContent = mine?.done ? `${placeName(mine.place)} of ${rows.length}` : "Didn't finish";
    badge.className = mine?.done && mine.place === 1 && rows.length > 1 ? "pb" : "rankup";
    // once per race: the podium, the record and any race headlines
    const key = `${test.race.code}:${test.race.round}`;
    if (box && rows.length >= 3 && !box.querySelector(".podium")) box.insertAdjacentHTML("afterbegin", podiumHtml(rows, d.settings));
    if (mine?.done && test.race.settled !== key) {
      test.race.settled = key;
      const fastest = Math.max(...rows.map((x) => x.wpm || 0));
      const out = recordRace(state.races, { place: mine.place, of: rows.length, upset: mine.place === 1 && mine.wpm < fastest }, new Date().getFullYear(), state.feats || {});
      state = { ...state, races: out.races, feats: addFeats(state.feats || {}, out.earned, Date.now()) };
      store.set("races", state.races); if (out.earned.length) store.set("feats", state.feats);
      for (const e of out.earned) toast(`EXTRA! ${headline(e.id, e)}`, "lv");
      if (mine.place === 1 && rows.length > 1) { playBell(cfg.bell); doneBand.classList.remove("slam"); void doneBand.offsetWidth; doneBand.classList.add("slam"); }
      if (user && cloud) pushExtras({ store, cloud, uid: user.uid, state }).then((next) => { if (next) state = { ...next, recent: state.recent }; });
    }
  }

  /* ---------- ghost races ---------- */
  // A past run replayed as a faint second caret: your best of the same kind, or (from the results)
  // the run you just typed, on the same words. The maths is in core/ghost.js.
  const ghostEl = document.createElement("div"); ghostEl.id = "ghost"; ghostEl.setAttribute("aria-hidden", "true");
  const ghostStat = $("#ghostStat"), liveGhost = $("#liveGhost");
  const ghostRuns = new Map(); // result id → stored run, so a best is only fetched once
  let ghostRaf = null;
  const plain = (s) => { const { ghost, ...rest } = s; return rest; };
  function stopGhost() { cancelAnimationFrame(ghostRaf); ghostRaf = null; cancelAnimationFrame(pacerRaf); pacerRaf = null; ghostEl.remove(); ghostStat.hidden = true; }
  // The best to race: one of the same kind, for galleys that keep bests.
  function bestGhostKey() {
    const s = test.source, o = test.opts;
    if (test.code) return modeKey({ kind: "code", snippet: test.snippet.id, mods: test.mods });
    if (test.quote) return s.kind === "quote" && !s.from ? modeKey({ kind: "quote", length: test.targets.length, mods: test.mods }) : null;
    if (s.kind !== "normal" || test.survival || test.flow || !(o.mode === "words" || o.mode === "time")) return null;
    return modeKey({ kind: "normal", mode: o.mode, length: o.mode === "time" ? o.length : test.targets.length, list: o.list, punct: o.punct, nums: o.nums, sudden: o.sudden, mods: test.mods });
  }
  async function loadRun(id) {
    if (ghostRuns.has(id)) return ghostRuns.get(id);
    let r = await store.getResult(id).catch(() => null);
    if (!r && cloud && user) r = await cloud.getResult(user.uid, id).then((d) => (d ? fromCloud(d) : null)).catch(() => null);
    if (!r?.keys?.length || !r.targets?.length) return null;
    ghostRuns.set(id, r);
    return r;
  }
  function wantBestGhost() {
    // the pacer: a steady caret at your target pace (not in races or survival, which have their own)
    if (cfg.ghost === "pacer") {
      if (test.race || test.survival || test.sprint || test.source.kind === "dsurv") return;
      const { tl } = ghostTrack({ pace: true, wpm: cfg.pace });
      raceAgainst({ tl, carry: true, who: `pacer ${cfg.pace}`, label: `vs pacer ${cfg.pace}` });
      return;
    }
    if (cfg.ghost !== "best") return;
    const key = bestGhostKey(), best = key && state.bests[key];
    if (!best?.id) return;
    const t = test;
    loadRun(best.id).then((r) => { if (r && test === t && !t.ended) raceAgainst({ keys: r.keys, targets: r.targets, who: "your best" }); });
  }
  function raceAgainst(g) {
    const same = !g.tl && g.targets.slice(0, test.targets.length).every((x, i) => x === test.targets[i]);
    const tl = g.tl || ghostTimeline(g.keys, g.targets);
    // a ghost that finished different words keeps going at its pace; one on these words stops where it stopped
    test.racer = { tl, who: g.who, words: g.words ?? null, same, carry: g.carry ?? (!same && tl.reach >= tl.total), lead: 0, shown: 0 };
    ghostEl.dataset.who = g.who; ghostEl.classList.remove("done"); ghostEl.hidden = true;
    track.appendChild(ghostEl);
    ghostStat.hidden = false; liveGhost.textContent = "level"; liveGhost.className = "";
    $("#ghostLabel").textContent = g.label || (g.who === "your best" ? "vs your best" : "vs your ghost");
    ghostFrame();
  }
  function ghostChars(ms) {
    const { tl, carry } = test.racer;
    return carry && ms > tl.end ? tl.reach + (ms - tl.end) * (tl.reach / Math.max(tl.end, 1)) : charsAt(tl, ms);
  }
  function syncStarts() { if (test.starts.length !== test.targets.length + 1) test.starts = wordStarts(test.targets); }
  function myChars() {
    syncStarts();
    const w = Math.min(test.cur, test.targets.length - 1);
    return test.starts[w] + Math.min(test.typed[w].length, test.targets[w].length);
  }
  // Put a ghost or a rival's caret where that many characters along this galley would be.
  function caretAt(el, chars) {
    syncStarts();
    const { w, p } = place(chars, test.starts, test.targets);
    const L = cache[w], len = test.targets[w].length;
    if (!L || !L.length) { el.hidden = true; return; } // lifted off the page: well behind you
    const at = p < len ? L[p] : null, last = L[len - 1];
    const x = at ? at.l : last.l + last.w, ref = at || last;
    const y = test.layout === "page" ? ref.t + ref.h / 2 - (FS.page[cfg.size] * 1.15) / 2 : 0;
    el.style.transform = `translate(${x}px,${y}px)`;
    el.hidden = false;
  }
  function ghostFrame() {
    ghostRaf = null;
    const rc = test?.racer; if (!rc || test.ended) return;
    const ms = elapsed() * 1000, chars = ghostChars(ms);
    caretAt(ghostEl, chars);
    ghostEl.classList.toggle("going", test.startT != null);
    const total = test.infinite ? Infinity : test.starts[test.targets.length] - 1;
    ghostEl.classList.toggle("done", test.startT != null && (chars >= total || (!rc.carry && ms >= rc.tl.end)));
    if (test.startT != null && now() - rc.shown > 120) {
      rc.shown = now();
      rc.lead = leadSecs(rc.tl, myChars(), ms);
      liveGhost.textContent = fmtLead(rc.lead);
      liveGhost.className = !Number.isFinite(rc.lead) || Math.abs(rc.lead) >= 0.05 ? (rc.lead > 0 ? "ahead" : "behind") : "";
    }
    ghostRaf = requestAnimationFrame(ghostFrame);
  }
  // At the finish: how it went. Survival is decided by distance, everything else by time to the same place.
  function raceResult(secs) {
    cancelAnimationFrame(ghostRaf); ghostRaf = null;
    const rc = test.racer;
    if (!rc || !test.committed || (test.died && !test.survival)) return;
    test.raceOut = test.survival && rc.words != null ? { words: test.committed - rc.words } : { lead: leadSecs(rc.tl, myChars(), secs * 1000) };
  }
  const ghostCard = () => test.committed && !test.flow && !test.race && !test.marathon
    ? `<div class="card"><h3>Race your ghost</h3><p>The same ${test.code ? "script" : test.quote ? "quote" : "words"} again, with this run replayed beside you as a ghost.</p><button class="go" id="btnGhost">Start</button></div>`
    : "";
  function wireGhost() {
    $("#btnGhost")?.addEventListener("click", () => {
      const r = test.lastResult; if (!r) return;
      newTest({ ...plain(test.source), ghost: { keys: r.keys, targets: r.targets, words: test.survival ? r.wordsDone : null } });
    });
  }

  /* ---------- modifiers on the desk ---------- */
  // The small panel on the paper (which modifiers, the lock, the ink pot, the deadline, the press
  // countdown), and one timer for the ones that run on the clock.
  let modTimer = null, hudMsg = null, hudMsgAt = 0;
  const keySound = () => (test?.typewriter ? "type" : cfg.sound);
  const locked = () => !!test && test.lock && test.startT != null && !test.ended;
  const clockStr = (secs) => { const a = Math.max(0, Math.ceil(secs)); return `${Math.floor(a / 60)}:${pad(a % 60)}`; };
  function hud(msg) { if (msg) { hudMsg = msg; hudMsgAt = now(); } drawHud(); }
  function lockNote() { hud("Locked in: no restarts until it's done"); }
  function refuse(msg) { hud(esc(msg)); const el = $("#modHud"); if (el) flash(el, "nope"); playErr(cfg.errSound, keySound()); }
  function drawHud() {
    const el = $("#modHud"); if (!el || !test) return;
    if ((!test.mods.length && !test.sudden && !test.duo) || test.ended) { el.hidden = true; return; }
    el.hidden = false;
    const bits = [];
    if (test.duo) {
      const d = test.duo, ms = elapsed() * 1000;
      const clock = d.rule === "time" && !d.solo && test.startT != null ? ` · ${Math.ceil(turnLeft(d.turn, ms).left / 1000)}s` : d.rule === "words" && !d.solo ? ` · ${d.turn - (test.committed % d.turn)} words` : "";
      bits.push(`<span class="mduo">${d.names.map((n, i) => `<b class="p${i}${d.active === i ? " on" : ""}">${esc(n)}</b>`).join(" ⇄ ")}${clock}${d.solo ? " · solo" : ""}</span>`);
    }
    if (!test.mods.length && !test.sudden) { if (hudMsg && now() - hudMsgAt < 1800) bits.push(`<span class="mmsg">${hudMsg}</span>`); el.innerHTML = bits.join(""); return; }
    const combo = comboOf(test.mods);
    bits.push(`<span class="mtags">${combo ? `<b>✦ ${esc(combo.name)}</b> ` : ""}${[...(test.sudden ? ["sudden"] : []), ...test.mods].map((id) => `<i title="${esc(MODS[id].label)}">${MODS[id].short}</i>`).join("")}</span>`);
    if (test.lock) bits.push(test.startT == null ? `<span class="mlock">🔒 arms on your first key</span>` : test.lockWarn != null ? `<span class="mlock warn">🔒 back in ${test.lockWarn}s or it's a forfeit</span>` : `<span class="mlock">🔒 locked in</span>`);
    if (test.ink) bits.push(`<span class="mink" title="Backspaces left">ink <i class="pot">${"▮".repeat(Math.min(test.ink.left, 20))}${"▯".repeat(Math.min(Math.max(0, test.ink.max - test.ink.left), 20))}</i> ${test.ink.left}</span>`);
    if (test.dl) {
      const w = Math.min(test.cur, test.targets.length - 1), span = deadlineMs(test.targets[w], test.dl.pace) / 1000;
      const left = test.startT == null ? span : Math.max(0, test.dl.open + span - elapsed());
      bits.push(`<span class="mdl" title="Time left for this word">deadline <i class="bar"><i style="transform:scaleX(${(left / span).toFixed(3)})"></i></i></span>`);
    }
    if (test.press) {
      const secs = elapsed();
      bits.push(test.press.by == null ? `<span class="mpress">ON THE PRESS · ${clockStr(secs)}</span>`
        : secs <= test.press.by ? `<span class="mpress${test.press.by - secs <= 5 ? " late" : ""}">PRINT IN ${clockStr(test.press.by - secs)}</span>`
        : `<span class="mpress late">LATE · +${clockStr(secs - test.press.by)}</span>`);
    }
    if (hudMsg && now() - hudMsgAt < 1800) bits.push(`<span class="mmsg">${hudMsg}</span>`); else hudMsg = null;
    el.innerHTML = bits.join("");
  }
  function modTick() {
    if (!test || test.ended) return;
    const t = now();
    if (test.lock) {
      // ten seconds away from the desk, clicked out or just idle, and it's a forfeit
      const away = test.pauseStart != null ? t - test.pauseStart : 0, idle = test.pauseStart == null && test.lastT != null ? t - test.lastT : 0;
      const gone = Math.max(away, idle);
      if (gone >= LOCKOUT.forfeitMs) { forfeit(away ? "left" : "idle"); return; }
      test.lockWarn = gone >= 4000 ? Math.ceil((LOCKOUT.forfeitMs - gone) / 1000) : null;
    }
    if (test.duo) syncTurn(t);
    if (test.dl && test.pauseStart == null) {
      const lim = test.dl.open + deadlineMs(test.targets[test.cur], test.dl.pace) / 1000;
      if (elapsed(t) >= lim) { space(t, { at: lim }); if (test.ended) return; }
    }
    drawHud();
  }
  function forfeit(why) {
    if (test.ended) return;
    test.forfeit = why; test.died = true;
    finish();
  }

  /* ---------- duos ---------- */
  // Whose turn it is (core/relay.js). Each key is tagged with who typed it; the pencil and the
  // letters take that player's colour; the progress line pulses the next one's in a timed turn's last two seconds.
  function duoWho(ch, t) {
    const d = test.duo; if (!d) return undefined;
    if (replaying) return replaying.p;
    if (d.online) return d.seat; // online, the keys you type are always yours
    if (d.rule === "split") { const h = handOf(ch); if (h != null) d.last = h; if (d.active !== d.last) { d.active = d.last; onSwap(); } return d.last; }
    syncTurn(t);
    return d.active;
  }
  function syncTurn(t) {
    const d = test.duo; if (!d || d.rule === "split" || test.ended) return;
    const ms = test.startT == null ? 0 : elapsed(t) * 1000;
    const owner = d.clean && test.typed[test.cur]?.length ? d.owner : null;
    const a = d.solo || d.rule === "sync" ? d.seat ?? 0 : turnOf({ rule: d.rule, turn: d.turn, ms, committed: test.committed, slips: d.slips, clean: d.clean, owner });
    if (d.rule === "time" && !d.solo) {
      const { left, warn } = turnLeft(d.turn, ms);
      stage.classList.toggle("baton", warn && test.startT != null && !(d.clean && owner != null && left > d.turn * 1000 - 50));
      stage.dataset.next = String(1 - a);
    }
    if (a !== d.active) {
      // a timed turn of yours just ended online: send what's left, and say how many keys there are
      if (d.online && d.rule === "time" && d.active === d.seat && !d.solo) flushRelay(Math.floor(ms / (d.turn * 1000)) - 1);
      d.active = a; onSwap();
    }
  }
  function onSwap() {
    const d = test.duo;
    stage.dataset.player = String(d.active);
    stage.classList.remove("baton");
    if (test.startT != null && d.rule !== "split") { playTick(); hud(`<b class="p${d.active}">${esc(d.names[d.active])}</b>'s turn`); flash(stage, "swap"); }
    drawHud();
  }
  // the relay strip on the finish band: each spell at the keys, in its player's colour, with an ink blot on the one that dropped it
  function relayStrip(sum, names, secs) {
    const total = Math.max(secs, 0.1);
    return `<div class="relay" aria-label="Relay strip">${sum.segs.map((x, i) => `<div class="rseg p${x.p}${i === sum.dropped ? " dropped" : ""}" style="flex:${Math.max(0.6, (x.secs / total) * 100).toFixed(2)}" title="${esc(names[x.p])}: ${x.secs.toFixed(1)}s, ${Math.round(x.wpm)} wpm, ${x.slips} ${x.slips === 1 ? "slip" : "slips"}"><b>${esc(names[x.p])}</b><span>${Math.round(x.wpm)} wpm${x.slips ? ` · ${x.slips}✗` : ""}</span></div>`).join("")}</div>`;
  }

  /* ---------- online duos ---------- */
  // A relay in a friend room: the two of you share one galley. Your keys go to the room in small
  // batches (storage/rooms.js sendKeys); your partner's arrive and are typed into your copy, in
  // order, so both screens show the same galley. Only the player whose turn it is can type. In a
  // timed relay the server's clock decides the turn, and the one handing over says how many keys
  // they sent, so the next one starts from exactly where they stopped.
  let replaying = null; // { at, p } while a partner's key is being typed into this copy
  const keyAt = (t) => (replaying ? replaying.at : elapsed(t));
  const stopMode = () => (test.duo?.online ? "off" : cfg.stop);
  function myTurn() {
    const d = test.duo;
    if (replaying || !d?.online || d.solo || d.rule === "sync" || test.ended) return true;
    if (test.startT == null) return false;
    syncTurn(now());
    if (d.active !== d.seat) { hud(`<b class="p${d.active}">${esc(d.names[d.active])}</b>'s turn`); return false; }
    if (d.rule === "time" && !batonReady()) { hud("Taking the baton…"); return false; }
    return true;
  }
  // a timed turn: wait for your partner's last keys before you start (or a moment, if they never say)
  function batonReady() {
    const d = test.duo, o = d.online, T = d.turn * 1000, ms = elapsed() * 1000, turn = Math.floor(ms / T);
    if (turn === 0) return true;
    if (o.ends.has(turn - 1)) return test.keys.length >= o.ends.get(turn - 1);
    return ms - turn * T > RELAY.graceMs;
  }
  const packRelay = (k) => (k.bs ? [-1, -1, "", 0, Math.round(k.at * 1000), 2, k.whole ? 1 : 0] : [k.w, k.pos, k.ch, k.ok ? 1 : 0, Math.round(k.at * 1000), k.space ? 1 : 0]);
  // the key just typed here goes out (not a partner's, and not in sync, where nothing's shared)
  function relayOut() {
    const o = test.duo?.online;
    if (!o || replaying || test.duo.rule === "sync" || test.duo.solo) return;
    if (!o.out.length) o.outN = test.keys.length - 1;
    o.out.push(packRelay(test.keys[test.keys.length - 1]));
    if (!o.timer) o.timer = setTimeout(flushRelay, 40);
  }
  function flushRelay(end = null) {
    const o = test.duo?.online; if (!o || !room) return;
    clearTimeout(o.timer); o.timer = null;
    if (o.out.length) { room.api.sendKeys(o.code, o.round, o.tid, { s: o.seat, n: o.outN, k: JSON.stringify(o.out) }).catch((e) => console.warn("Couldn't send keys", e)); o.out = []; }
    if (end != null) room.api.sendKeys(o.code, o.round, o.tid, { s: o.seat, n: test.keys.length, k: "[]", end }).catch(() => {});
  }
  // a batch from the room: your partner's keys, typed into this copy in order (gaps wait for the rest)
  function onRelayBatch(b) {
    const o = test.duo?.online; if (!o || !b || b.s === o.seat) return;
    if (b.end != null) o.ends.set(b.end, b.n);
    let keys = [];
    try { keys = JSON.parse(b.k || "[]"); } catch { return; }
    if (keys.length) o.pending.set(b.n, keys);
    drainRelay();
  }
  function drainRelay() {
    const o = test.duo?.online; if (!o) return;
    for (const [n] of [...o.pending]) if (n + o.pending.get(n).length <= test.keys.length) o.pending.delete(n); // already have these
    while (o.pending.has(test.keys.length) && !test.ended) {
      const n = test.keys.length, keys = o.pending.get(n); o.pending.delete(n);
      for (const k of keys) { if (test.ended) break; typeRemote(k, 1 - o.seat); }
    }
    drawHud();
  }
  function typeRemote([w, , ch, , ms, flags, extra], p) {
    replaying = { at: ms / 1000, p };
    const t = now();
    try {
      if (flags === 2) back(!!extra, t);
      else if (flags === 1) space(t);
      else char(ch, t);
    } finally { replaying = null; }
    if (test.cur !== w && flags !== 1 && flags !== 2 && w >= 0) console.warn("Relay out of step at word", w, "here", test.cur);
  }
  function stopRelay() {
    const o = test?.duo?.online; if (!o) return;
    flushRelay(); o.unsub?.(); o.unsub = null;
  }

  /* ---------- timing ---------- */
  const now = () => performance.now();
  let metro = null;
  function elapsed(at) {
    if (test.startT == null) return 0;
    const t = at ?? now();
    return (t - test.startT - test.pausedTotal - (test.pauseStart != null ? t - test.pauseStart : 0)) / 1000;
  }
  // Returns ms since the previous key, or null when that number can't be trusted.
  function stamp(t) {
    let dt = null;
    if (test.startT == null) {
      test.startT = t;
      if (cfg.metronome && !test.race) {
        clearInterval(metro);
        metro = setInterval(() => { if (!test.ended && test.pauseStart == null) playTick(); }, beatMs(cfg.pace));
      }
      if (test.infinite) ticker = setInterval(() => { updateLive(); if (test.limit && elapsed() >= test.limit) finish(); if (test.survival) checkFloor(); }, 100);
      if (test.lock || test.dl || test.press || test.duo) { clearInterval(modTimer); modTimer = setInterval(modTick, 40); }
      if (test.lock) document.body.classList.add("locked");
      tag.querySelectorAll(".duoname").forEach((i) => { i.disabled = true; });
    } else if (!test.gap && test.lastT != null) { dt = t - test.lastT; if (dt > 2000) dt = null; }
    test.lastT = t; test.gap = false;
    pencil.classList.remove("idle");
    if (cfg.focus) document.body.classList.add("typing-now");
    if (cfg.quietTop !== false) document.body.classList.add("quiet"); // the top bar fades until the mouse moves
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { pencil.classList.add("idle"); document.body.classList.remove("typing-now"); }, 1200);
    return dt;
  }

  /* ---------- keyboard ---------- */
  input.addEventListener("keydown", (e) => {
    if (locked() && (e.key === "Tab" || e.key === "Escape")) { e.preventDefault(); lockNote(); return; }
    if (test.race && !test.ended) {
      // a race can't be restarted or skipped, and nothing counts before the start
      if (e.key === "Tab" || e.key === "Escape" || test.startT == null) { e.preventDefault(); return; }
    }
    if (e.key === "Tab") { e.preventDefault(); test.ended ? nextFromResults() : fresh(); return; }
    // finished: a space typed out of habit (or any letter) mustn't scroll the page away from the results
    if (test.ended) { if (e.key === "Enter") { e.preventDefault(); $("#btnPractice")?.click(); } else if (e.key === "Escape" && test.quote && !test.race) { e.preventDefault(); restart(); } else if (e.key === " ") e.preventDefault(); return; }
    if (e.key === "Escape") { e.preventDefault(); if (test.flow) { if (test.committed) finish(); } else if (test.marathon && test.committed) finish(); else restart(); return; }
    if (e.repeat) { e.preventDefault(); return; }
    if (e.metaKey || (e.ctrlKey && e.key !== "Backspace") || (e.altKey && e.key !== "Backspace")) return;
    const t = e.timeStamp;
    if (e.key === "Backspace") { e.preventDefault(); back(e.ctrlKey || e.altKey, t); return; }
    if (e.key === "Enter") { e.preventDefault(); if (test.code) space(t); return; }
    if (e.key === " ") {
      e.preventDefault();
      if (!test.code) space(t);
      // in code, space ends the line once it's typed (auto indentation); otherwise it's a character
      else if (cfg.indent === "auto" && test.typed[test.cur].length >= test.targets[test.cur].length) space(t);
      else char(" ", t);
      return;
    }
    if (e.key.length === 1) { e.preventDefault(); char(e.key, t); }
  });

  function char(ch, t) {
    if (!myTurn()) return;
    const w = test.cur, tgt = test.targets[w], typed = test.typed[w];
    if (typed.length >= tgt.length + 10) return;
    const pos = typed.length, exp = pos < tgt.length ? tgt[pos] : null, ok = ch === exp;
    if (!ok && stopMode() === "letter" && !test.sudden && !test.survival && !test.blind && !test.dl) {
      // the miss still counts, but you can't move on until the right key
      const dt = stamp(t), p = duoWho(ch, t);
      test.keys.push({ w, pos, exp, ch, ok: false, dt, at: keyAt(t), p }); relayOut();
      test.total++; test.werr[w]++; test.gap = true;
      if (test.duo?.rule === "tag") { test.duo.slips++; syncTurn(t); }
      if (exp != null) flash(wordEls[w].children[pos], "nope"); else flash(wordEls[w], "nope");
      playErr(cfg.errSound, keySound()); updateLive();
      return;
    }
    const dt = stamp(t), p = duoWho(ch, t);
    if (test.duo && !typed.length) test.duo.owner = test.duo.active; // clean handoff: this word is theirs to finish
    test.typed[w] = typed + ch;
    test.keys.push({ w, pos, exp, ch, ok, dt, at: keyAt(t), p }); relayOut();
    test.total++; if (ok) test.okKeys++; else test.werr[w]++;
    if (!ok && test.duo?.rule === "tag") { test.duo.slips++; syncTurn(t); } // you slipped: your partner's turn
    if (exp != null) {
      if (ok) setLetter(w, pos, test.duo ? `ok p${p}` : "ok", exp);
      else setLetter(w, pos, "bad", ch === " " ? "·" : ch, exp === " " ? "␣" : exp); // what you typed, struck through, the right letter above
    } else {
      const s = document.createElement("span"); s.className = "l extra"; s.textContent = ch === " " ? "·" : ch; wordEls[w].appendChild(s); measure();
    }
    ok ? playKey(keySound()) : playErr(cfg.errSound && !test.blind, keySound());
    placeCaret(); updateLive();
    if (!ok && test.sudden) { test.died = true; finish(t); return; }
    if (!ok && test.survival) { hit("miss", t, w); if (test.ended) return; }
    if ((!test.infinite || test.fixedEnd) && !test.ladder && w === test.targets.length - 1 && test.typed[w] === tgt) { commitWord(w); finish(t); }
  }
  // forced: Deadline moving the caret on when a word's window closes, at that moment (at)
  function space(t, forced = null) {
    if (!forced && !myTurn()) return;
    const w = test.cur, typed = test.typed[w], tgt = test.targets[w];
    if (!typed.length && !forced) return;
    if (!forced && stopMode() !== "off" && !test.sudden && !test.survival && !test.blind && !test.dl && typed !== tgt) { flash(wordEls[w], "nope"); playErr(cfg.errSound, keySound()); return; }
    const dt = stamp(t), ok = typed === tgt, missed = Math.max(0, tgt.length - typed.length);
    // the space itself is only a mistake when it skips letters; a wrong letter was already counted
    const keyOk = missed === 0;
    const at = forced ? forced.at : keyAt(t), p = duoWho(" ", t);
    test.keys.push({ w, pos: typed.length, exp: " ", ch: " ", ok: keyOk, dt, space: true, missed, at, p }); relayOut();
    if (test.duo) { test.duo.owner = null; if (!keyOk && test.duo.rule === "tag") test.duo.slips++; }
    test.reopened = null;
    if (test.dl) test.dl.open = at; // the next word's window opens now
    if (forced) { flash(wordEls[w], "nope"); hud(`Too slow: <b>${esc(tgt)}</b> went to press`); }
    if (test.typewriter && (test.lineChars += tgt.length + 1) >= 60) { test.lineChars = 0; playBell(true); }
    test.total++; if (keyOk) test.okKeys++;
    test.werr[w] += missed;
    for (let p = typed.length; p < tgt.length; p++) setLetter(w, p, p === typed.length ? "miss gap" : "miss", tgt[p]);
    // a space that skips letters can end a survival run, and then the word doesn't count as survived
    if (test.survival && missed) { hit("miss", t, w); if (test.ended) return; }
    commitWord(w); playKey(keySound());
    if (!ok && test.sudden) { test.died = true; finish(t); return; }
    if (test.gate && test.total >= 50 && (test.okKeys / test.total) * 100 < test.gate) { test.died = true; test.gated = true; finish(t); return; }
    if (test.ladder && ladderStep(w, t)) return;
    if (test.survival && afterWord(w, t)) return;
    if ((!test.infinite || test.fixedEnd) && w === test.targets.length - 1) { finish(t); return; }
    test.cur++;
    ensureMore(); maybeShift(); placeCaret(); updateLive();
    if (test.survival) milestones();
    if (test.duo) syncTurn(t);
  }
  /* ---------- the clean ladder ---------- */
  // After each word: a rung up, back to the bottom, or retired; at the end of a round, the next one.
  function ladderStep(w, t) {
    const word = test.targets[w], clean = test.typed[w] === word && !test.werr[w];
    const res = ladderMark(test.ladder, word, clean);
    if (res) wordEls[w].classList.add(res === "retired" ? "retired" : res === "up" ? "rung" : "slid");
    if (res === "retired") playBell(cfg.bell);
    if (w === test.targets.length - 1) {
      const add = ladderDone(test.ladder) ? [] : nextRound(test.ladder, test.rand, word);
      if (!add.length) { updateTag(); finish(t); return true; }
      const start = test.targets.length;
      test.targets.push(...add); test.typed.push(...add.map(() => "")); test.werr.push(...add.map(() => 0));
      renderFrom(start); measure();
    }
    updateTag();
    return false;
  }
  /* ---------- sprint intervals ---------- */
  // Driven by the word you're on: the paper tints for a sprint, a bell marks each change, and in
  // the easy stretches a faint pacer runs from where you are at your usual speed.
  let pacerRaf = null;
  function sprintTick() {
    const sp = test.sprint; if (!sp || test.ended) return;
    const st = stretchOf(Math.min(test.cur, test.targets.length - 1), sp.len);
    sp.st = st;
    if (st.kind !== sp.kind || (st.kind === "easy" && sp.pacer && !sp.pacing && test.startT != null)) {
      if (sp.kind && st.kind !== sp.kind && test.startT != null) playBell(cfg.bell);
      sp.kind = st.kind;
      stage.classList.toggle("sprinting", st.kind === "sprint");
      stopPacer();
      if (st.kind === "easy" && sp.pacer && test.startT != null) {
        syncStarts();
        const end = test.starts[Math.min(st.start + sp.len, test.targets.length)] - 1;
        sp.pacing = { t0: elapsed() * 1000, c0: myChars(), end, perMs: (sp.pace * 5) / 60000 };
        ghostEl.dataset.who = `easy · ${sp.pace} wpm`; ghostEl.classList.remove("done"); track.appendChild(ghostEl);
        pacerFrame();
      }
    }
  }
  function pacerFrame() {
    pacerRaf = null;
    const p = test.sprint?.pacing; if (!p || test.ended) return;
    const chars = Math.min(p.c0 + (elapsed() * 1000 - p.t0) * p.perMs, p.end);
    caretAt(ghostEl, chars); ghostEl.classList.add("going"); ghostEl.classList.toggle("done", chars >= p.end);
    pacerRaf = requestAnimationFrame(pacerFrame);
  }
  function stopPacer() {
    cancelAnimationFrame(pacerRaf); pacerRaf = null;
    if (test.sprint) test.sprint.pacing = null;
    if (!test.racer) ghostEl.remove();
  }

  /* ---------- survival ---------- */
  // Reaching a new region, and passing your best run: a bell, and the label stamps itself.
  function milestones() {
    if (regionStart(test.cur) && test.cur > 0) { wordEls[test.cur]?.classList.add("reached"); playBell(cfg.bell); }
    if (test.ghost != null && !test.beatGhost && test.committed > test.ghost) {
      test.beatGhost = true;
      wordEls[test.ghost]?.classList.add("beaten");
      playBell(cfg.bell); toast(`Past your best of ${test.ghost} words. Keep going.`, "pb");
      updateTag();
    }
  }
  // A life lost: printed on the roll as a void, and the run ends at none.
  // w: the word a mistake was in; each word costs at most one life, at its first mistake.
  function hit(why, t, w = null, at = null) {
    if (w != null) { if (!costsLife(test.charged, w)) return; test.charged.add(w); }
    if (why === "slow") test.keys.push({ life: true, at: at ?? elapsed(t) }); // logged, so the server can check it
    test.lives = loseLife(test.lives); test.lost[why]++; test.cleanRun = 0;
    const r = document.createElement("div"); r.className = "r bad void";
    r.innerHTML = `<span>VOID · ${why === "slow" ? "TOO SLOW" : esc(test.targets[w]).toUpperCase()}</span><span>${test.lives} LEFT</span>`;
    rows.prepend(r);
    flash(liveProg, "lost");
    updateLive();
    if (!test.lives) { test.died = true; finish(t); }
  }
  // After each finished word: regen, the speed floor, and the end of the roll. True if the run ended.
  function afterWord(w, t) {
    test.commits[test.committed - 1] = elapsed(t);
    test.commits.length = test.committed;
    if (test.typed[w] === test.targets[w] && !test.werr[w]) {
      const r = afterCleanWord({ lives: test.lives, max: test.opts.surv.lives, run: test.cleanRun, regen: test.opts.surv.regen });
      test.cleanRun = r.run;
      if (r.regained) {
        test.lives = r.lives; test.regained++;
        const row = document.createElement("div"); row.className = "r fixed";
        row.innerHTML = `<span>REFUND · ${SURVIVAL.regenEvery} CLEAN</span><span>${test.lives} LEFT</span>`;
        rows.prepend(row); flash(liveProg, "gain");
      }
    } else test.cleanRun = 0;
    if (checkFloor(t)) return true;
    if (test.committed >= SURVIVAL.maxWords) { finish(t); return true; }
    return false;
  }
  // The speed floor: too slow over the last 10 words costs a life, then the window starts again.
  function checkFloor(t) {
    const floor = test.opts.surv.floor;
    if (!floor || test.ended || test.startT == null || test.pauseStart != null) return false;
    const now = elapsed(t);
    const lens = test.targets.slice(0, test.committed).map((x) => x.length);
    const wpm = rollingWpm({ commits: test.commits, lens, since: test.floorSince, sinceAt: test.floorAt, now });
    if (wpm == null || wpm >= floor) return false;
    test.floorSince = test.committed; test.floorAt = now;
    hit("slow", t, null, now);
    return test.ended;
  }
  function commitWord(w) {
    const ok = test.typed[w] === test.targets[w];
    test.committed++;
    if (ok) test.okChars += test.targets[w].length + 1;
    test.streak = ok ? test.streak + 1 : 0; test.best = Math.max(test.best, test.streak);
    const s = test.blind ? 0 : test.streak; // Blind keeps the streak to itself
    stage.classList.toggle("heat1", s >= 25 && s < 50); stage.classList.toggle("heat2", s >= 50 && s < 100); stage.classList.toggle("heat3", s >= 100);
    if (ok && (s === 25 || s === 50 || s === 100 || (s > 100 && s % 100 === 0))) { playBell(cfg.bell); flash(liveStreak, "mile"); }
    if (test.marathon) kmLap(w); // under the word's own row, so stepping back into the word takes only that
    printRow(w);
    if (!ok) { test.corrections.push({ w, note: describe(test.targets[w], test.typed[w]) }); renderCorrections(); }
  }
  // Marathon: a row on the till roll at each kilometre, with that kilometre's pace
  function kmLap(w) {
    const m = test.marathon, ground = m.off[w] + test.targets[w].length + 1;
    while (m.nextKm * MARATHON.km <= Math.min(ground, m.distance - 1)) {
      const at = elapsed(), prev = m.laps.length ? m.laps[m.laps.length - 1] : 0, secs = Math.max(at - prev, 0.001);
      m.laps.push(at);
      const row = document.createElement("div"); row.className = "r fixed";
      row.innerHTML = `<span>KM ${m.nextKm} · ${fmtTime(secs)}</span><span>${Math.round(MARATHON.km / 5 / (secs / 60))} WPM</span>`;
      rows.prepend(row); flash(liveProg, "mile");
      if (m.distance >= 20000 && m.nextKm === Math.floor(m.distance / 2 / MARATHON.km)) hud(`Halfway in ${fmtTime(at)}`);
      m.nextKm++;
    }
  }
  /** How far along the course you are, in characters: words done plus the letters of this one. */
  function groundNow() {
    const m = test.marathon; if (!m) return 0;
    const w = Math.min(test.cur, test.targets.length - 1);
    return Math.min(m.distance, (m.off[w] ?? 0) + Math.min(test.typed[w]?.length || 0, test.targets[w]?.length || 0));
  }
  function back(whole, t) {
    if (test.ended || !myTurn()) return;
    if (test.nobs) { refuse("No backspace: it stays as typed"); return; }
    if (cfg.backspace === "off" && !test.duo?.online) return;
    const w = test.cur, typed = test.typed[w], tgt = test.targets[w];
    if (!typed.length) {
      // Proofread steps back into the last word whatever the backspace setting; Deadline never does,
      // and nor does an online relay (your partner's screen couldn't follow)
      if (test.dl || test.duo?.online || (cfg.backspace === "word" && !test.proof)) return;
      // step back into the previous word only if it was wrong and is still on screen
      if (w - 1 >= test.first && w > 0 && test.typed[w - 1] !== test.targets[w - 1]) {
        test.cur--; const pw = w - 1, pt = test.targets[pw];
        test.reopened = pw;
        for (let p = test.typed[pw].length; p < pt.length; p++) setLetter(pw, p, "", pt[p]);
        test.werr[pw] -= Math.max(0, pt.length - test.typed[pw].length);
        if (test.corrections.length && test.corrections[test.corrections.length - 1].w === pw) { test.corrections.pop(); renderCorrections(); }
        rows.firstElementChild?.remove();
        test.committed--; test.streak = 0;
        if (test.survival) { test.commits.pop(); test.floorSince = Math.min(test.floorSince, test.commits.length); }
        playKey(keySound()); placeCaret(); updateLive();
      }
      return;
    }
    if (test.proof && test.reopened !== w) { refuse("Proofread: finish the word, then come back to it"); return; }
    if (test.ink) {
      if (test.ink.left <= 0) { refuse("Out of ink"); return; }
      test.ink.left--; hud();
    }
    const next = whole ? "" : typed.slice(0, -1);
    let removedExtra = false;
    for (let p = typed.length - 1; p >= next.length; p--) {
      if (p >= tgt.length) { wordEls[w].lastChild.remove(); removedExtra = true; }
      else setLetter(w, p, "", tgt[p]);
    }
    test.typed[w] = next;
    test.keys.push({ bs: true, whole: !!whole, at: keyAt(t), p: duoWho("", t) }); relayOut();
    test.lastT = t; test.gap = true;
    if (removedExtra) measure();
    playKey(keySound()); placeCaret();
  }
  const label = (w) => (test.code ? `line ${test.lineNo[w]}` : test.targets[w]);
  function renderCorrections() {
    if (test.blind && !test.ended) { corrList.innerHTML = `<li class="none">Blind: the marks come at the end.</li>`; return; }
    const list = test.corrections.slice(-4).reverse();
    corrList.innerHTML = list.length
      ? list.map((c) => `<li>${esc(label(c.w))} · <span>${esc(c.note)}</span></li>`).join("")
      : `<li class="none">Nothing to mark yet.</li>`;
  }

  /* ---------- till roll ---------- */
  function galleyWhat() {
    if (test.code) return `SCRIPT · ${test.snippet.title.toUpperCase()}`;
    if (test.quote) return `QUOTE${test.quote.source ? " · " + test.quote.source.toUpperCase() : ""}`;
    if (test.source.kind === "practice") return "PRACTICE";
    if (test.source.kind === "room") return `RACE ${test.source.round} · ROOM ${test.source.code}`;
    if (test.source.kind === "daily") return `DAILY · ${dayLabel(test.source.day).toUpperCase()}`;
    if (test.source.kind === "challenge") return `CHALLENGE · ${test.opts.mode === "time" ? test.opts.length + " SECONDS" : test.targets.length + " WORDS"}`;
    if (test.flow) return "FLOW";
    if (test.marathon) return `${(distanceByChars(test.marathon.distance)?.name || "MARATHON").toUpperCase()} · ${test.marathon.distance.toLocaleString("en")} M`;
    if (test.source.kind === "dsurv") return `DAILY SURVIVAL · ${dayLabel(test.source.day).toUpperCase()}`;
    if (test.survival) return `SURVIVAL · ${survivalLabel(test.opts.surv).toUpperCase()}`;
    return test.infinite ? `${test.opts.length} SECONDS` : `${test.targets.length} WORDS`;
  }
  function startReceipt() {
    receipt.className = "receipt";
    receipt.innerHTML = `<div class="rhead"><b>CORRATYPE</b><span>GALLEY ${galleyNo()} · ${esc(galleyWhat())}<br>${stampDate()}</span></div><div class="dash"></div><div class="rows"></div>`;
    rows = receipt.querySelector(".rows");
  }
  function printRow(w) {
    const ok = test.typed[w] === test.targets[w], e = test.werr[w];
    const s = test.blind ? { cls: "", txt: "··" } : !ok ? { cls: "bad", txt: `${Math.max(1, e)} MISS` } : e ? { cls: "fixed", txt: "FIXED" } : { cls: "", txt: "ok" };
    const r = document.createElement("div");
    r.className = "r" + (s.cls ? " " + s.cls : "");
    const name = test.code ? `L${pad(test.lineNo[w])} ${test.targets[w].trim()}` : test.targets[w];
    r.innerHTML = `<span>${esc(name)}</span><span>${s.txt}</span>`;
    rows.prepend(r);
    if (rows.childElementCount > 400) rows.lastElementChild.remove(); // a marathon's roll keeps its last 400
  }

  /* ---------- focus ---------- */
  input.addEventListener("blur", () => {
    if (!test.ended) stage.classList.add("unfocused");
    if (test.startT != null && !test.ended && test.pauseStart == null && !test.race) test.pauseStart = now();
    document.body.classList.remove("typing-now");
  });
  input.addEventListener("focus", () => {
    stage.classList.remove("unfocused");
    if (test.pauseStart != null) { test.pausedTotal += now() - test.pauseStart; test.pauseStart = null; test.gap = true; }
  });
  stage.addEventListener("mousedown", (e) => { e.preventDefault(); focusInput(); });
  document.addEventListener("keydown", (e) => {
    if (!statsView.hidden) {
      if (e.key === "/" && location.hash === "#settings" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); $("#setFind")?.focus(); return; }
      if (e.key === "Escape" && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); location.hash = ""; }
      else if (e.key === "Enter" && e.target.tagName !== "INPUT" && e.target.tagName !== "BUTTON" && ($("#roomGhosts") || $("#roomStart"))) { e.preventDefault(); ($("#roomGhosts") || $("#roomStart")).click(); }
      return;
    }
    if (document.activeElement === input || e.target.tagName === "INPUT") return;
    if (e.target.tagName === "BUTTON" && (e.key === "Enter" || e.key === " ")) return;
    if (e.key === "Tab") { e.preventDefault(); if (test.race && !test.ended) return; if (locked()) { lockNote(); return; } test.ended ? nextFromResults() : fresh(); return; }
    // finished: a space typed out of habit (or any letter) mustn't scroll the page away from the results
    if (test.ended) { if (e.key === "Enter") { e.preventDefault(); $("#btnPractice")?.click(); } else if (e.key === "Escape" && test.quote && !test.race) { e.preventDefault(); restart(); } else if (e.key === " ") e.preventDefault(); return; }
    if (!e.metaKey && !e.ctrlKey && e.key.length === 1) { e.preventDefault(); focusInput(); }
  });
  addEventListener("resize", () => {
    if (!test || !statsView.hidden) return;
    if (test.ended) { if (lastChart && lastChart.box.isConnected) drawChart(lastChart.box, lastChart.d, lastChart.ctx); }
    else { measure(); placeCaret(true); }
  });
  document.fonts?.ready.then(() => { if (test && !test.ended) { measure(); placeCaret(true); } });

  /* ---------- finishing ---------- */
  function nextFromResults() {
    if (test.race) { location.hash = room ? "room=" + room.code : "room"; return; }
    if (test.code || test.quote) { fresh(); return; }
    if (test.source.kind === "duo") { newTest(duoSource()); return; }
    newTest({ kind: test.source.kind === "drill" ? "drill" : "normal" });
  }
  async function finish(t) {
    if (test.ended) return;
    test.ended = true; clearInterval(ticker); clearInterval(metro); clearTimeout(idleTimer); clearInterval(modTimer);
    stage.classList.remove("sprinting"); cancelAnimationFrame(pacerRaf); pacerRaf = null;
    // the reveal: Blind's marks, Hidden's words, and the pencil and the right way round again
    document.body.classList.remove("locked");
    if (test.blind) { stage.classList.remove("blindmod"); stage.classList.add("reveal"); }
    stage.classList.remove("hiddenmod", "mirrormod", "nocaretmod", "fogmod");
    drawHud();
    const secs = elapsed(t);
    lookahead(); // unfade
    raceResult(secs);
    if (test.race) { clearTimeout(test.race.goTimer); clearInterval(test.race.ghostTick); }
    const r = analyse(test, secs);
    if (test.duo?.online) flushRelay();
    if (test.race && test.startT != null) sendRun({ final: true, r, secs });
    document.body.classList.add("ended"); document.body.classList.remove("typing-now", "quiet");
    input.blur(); stage.classList.remove("unfocused"); pencil.classList.add("idle");
    const s = test.source;
    const result = buildResult({
      id: uuid(), userId: state.profile.id, at: Date.now(), session: test, stats: r,
      meta: {
        kind: test.duo && s.kind === "room" ? "duo" : s.kind, mode: test.code ? "code" : test.quote ? "quote" : s.kind === "practice" ? "practice" : test.flow ? "flow" : test.opts.mode,
        length: test.code || test.quote || s.kind === "practice" ? test.targets.length : test.opts.mode === "time" || test.marathon ? test.opts.length : test.opts.mode === "words" ? test.targets.length : null,
        list: test.code || test.quote || test.survival ? null : test.opts.list,
        surv: test.survival ? { ...test.opts.surv, left: test.lives } : null, punct: !test.code && !test.quote && !!test.opts.punct, nums: !test.code && !test.quote && !!test.opts.nums, sudden: test.sudden,
        snippet: test.code ? test.snippet.id : test.quote ? test.quote.id : null, seed: test.seed, wordsDone: test.committed, lend: cfg.lendGhosts !== false,
        mods: test.mods, modOpts: test.dl ? { deadline: test.dl.pace } : null, forfeit: !!test.forfeit,
        duo: test.duo ? { names: test.duo.names, rule: test.duo.rule, turn: test.duo.turn, clean: !!test.duo.clean, who: whoString(test.keys), ...(test.duo.online ? { online: { code: test.duo.online.code, round: test.duo.online.round, team: test.duo.online.tid, uids: test.duo.online.team, seat: test.duo.seat } } : {}), ...(test.duo.partnerLeft || (test.duo.online && test.duo.solo) ? { solo: true } : {}) } : null
      }
    });
    if (test.marathon) {
      const m = test.marathon;
      m.finished = m.done && test.committed >= test.targets.length;
      m.splits = splitsFrom(result.keys, result.targets, m.distance, m.finished ? r.secs : null);
      result.splits = packSplits(m.splits);
      if (!m.finished) result.dnf = true;
    }
    test.lastResult = result;
    if (welcomeOff && test.committed) { welcomeOff(); welcomeOff = null; }
    const thisGalley = galleyNo();
    const earlierDailies = state.recent.filter((x) => x.kind === "daily");
    let change = null;
    if (test.committed > 0) {
      const out = await record(store, state, result, r.words);
      state = out.state; change = out.change;
      // send it to the account in the background; a failure is retried at the next sync
      if (accountsEnabled) {
        const uid = user?.uid;
        if (uid) { sync = "syncing"; renderNavs(); }
        const finished = test;
        pushGalley({ store, cloud, uid, state, result, words: r.words }).then((next) => {
          if (next) { state = { ...next, recent: state.recent }; sync = "synced"; }
          else if (uid) { sync = "error"; syncError = "offline? it will retry"; }
          updateStanding();
          // the finish band is drawn by now; only add to it if it's still this galley's
          if (next && (result.kind === "daily" || result.kind === "dsurv") && test === finished) showBoardPlace(result, moreBox());
          if (next && change?.inTop && test === finished) showPpPlace(result, moreBox());
          if (next && modeBoardKey(result) && test === finished) showModePlace(result, moreBox());
        });
      }
    }
    showDone(r, change, thisGalley, earlierDailies);
    finishReceipt(r);
    test.code ? codeResults(r, thisGalley) : wordResults(r, thisGalley);
    updateStanding(); renderConfig();
  }

  // Marathon: the line under the stamp
  function marathonLine(r) {
    const m = test.marathon, name = distanceByChars(m.distance)?.name || fmtKm(m.distance);
    if (!m.finished) return `Dropped out at ${fmtKm(m.off[test.committed] ?? m.covered)} of ${fmtKm(m.distance)}, after ${fmtTime(r.secs)}. It's kept, but a best needs the line.`;
    const shape = paceShape(m.splits);
    const how = !shape ? "" : Math.abs(shape.fade) < 1 ? " Even pace, both halves." : shape.negative ? ` Negative split: the second half ${Math.abs(shape.fade).toFixed(0)}% quicker.` : ` The second half ${shape.fade.toFixed(0)}% slower.`;
    return `${name} in ${fmtTime(r.secs)}, ${Math.round(r.wpm)} wpm.${how}`;
  }
  function showDone(r, change, no, earlierDailies) {
    const n = test.committed, clean = r.errors === 0 && r.corrections === 0 && !test.died;
    const unit = test.code ? (n === 1 ? "line" : "lines") : n === 1 ? "word" : "words";
    const what = test.code ? `${test.snippet.title} · ${n} ${unit}` : test.duo ? `${test.duo.names.join(" & ")} · ${n} ${unit}` : `${n} ${unit}`;
    const marks = test.corrections.length;
    let stamp;
    if (test.survival) stamp = { cls: test.died ? "" : " grade clean", big: String(n), small: test.died ? "words survived" : test.committed >= SURVIVAL.maxWords ? "the whole roll" : "words, still standing", aria: `Survived ${n} words` };
    else if (test.marathon) {
      const m = test.marathon, name = distanceByChars(m.distance)?.name || fmtKm(m.distance);
      stamp = m.finished
        ? { cls: " time", big: fmtTime(r.secs), small: `${esc(name)} · ${r.acc.toFixed(1)}%`, aria: `Finished the ${name.toLowerCase()} in ${fmtTime(r.secs)}, ${r.acc.toFixed(1)}% accuracy` }
        : { cls: "", big: "DNF", small: `out at ${fmtKm(m.off[test.committed] ?? m.covered)}`, aria: `Did not finish: stopped at ${fmtKm(m.off[test.committed] ?? m.covered)}` };
    }
    else if (test.forfeit) stamp = { cls: "", big: "Forfeit", small: test.forfeit === "idle" ? "left idle" : "left the desk", aria: "Forfeit: Lockout ended it when you left" };
    else if (test.gated) stamp = { cls: "", big: "Stopped", small: `under ${test.gate}%`, aria: `Stopped by the accuracy gate at ${test.gate}%` };
    else if (test.died) stamp = { cls: "", big: "Spiked", small: "one mistake", aria: "Spiked: sudden death ended on a mistake" };
    else {
      const g = grade(r.acc);
      stamp = { cls: " grade" + (g === "SS" ? " clean" : ""), big: g, small: clean ? "perfect · no corrections" : `${r.acc.toFixed(1)}% accurate`, aria: `Grade ${g}, ${r.acc.toFixed(1)}% accuracy` };
    }
    const lostBits = test.survival ? [test.lost.miss ? `${test.lost.miss} ${test.lost.miss === 1 ? "word" : "words"} wrong` : "", test.lost.slow ? `${test.lost.slow} too slow` : "", test.regained ? `${test.regained} regained` : ""].filter(Boolean).join(", ") : "";
    let sub = test.survival && test.race && !test.died ? "Last one standing: everyone else was out."
      : test.survival
      ? (test.died ? `Out of lives on word ${n + 1}${lostBits ? `: ${lostBits}` : ""}.${test.ghost != null && n < test.ghost ? ` ${test.ghost - n} short of your best (${test.ghost}).` : ""}` : test.committed >= SURVIVAL.maxWords ? `The roll ran out at ${n} words with ${test.lives} ${test.lives === 1 ? "life" : "lives"} left. Nothing more to type.` : `Stopped with ${test.lives} ${test.lives === 1 ? "life" : "lives"} left${lostBits ? ` (${lostBits})` : ""}.`)
      : test.marathon ? marathonLine(r)
      : test.forfeit ? `Lockout: ${test.forfeit === "idle" ? "ten seconds without a key" : "ten seconds away from the desk"}, so it's a forfeit. It's kept, but earns no PP and can't be a best.`
      : test.died ? `Sudden death: out on word ${n}.` : clean ? "Not a mark on it." : `${marks} ${marks === 1 ? "correction" : "corrections"} marked · best clean streak ${r.best}`;
    let badges = "";
    const bestWas = (b) => (b.words != null ? `${b.words} words` : b.score.toFixed(1));
    if (change?.isBest) badges += `<span class="pb">New best${change.previous ? ` · was ${bestWas(change.previous)}` : ""}</span>`;
    if (change?.pp != null) badges += `<span class="ppb" title="Performance points for this galley">${change.pp.toFixed(1)} PP</span>`;
    // modifiers: the bonus they earned (only those the keystrokes prove), a named combo, the reveal
    const bonus = test.mods.length && test.lastResult ? modBonus(test.lastResult) : null;
    if (change?.pp != null && bonus?.mult > 1) badges += `<span class="ppb mult" title="${esc(bonus.ids.map((id) => MODS[id].label).join(", "))}">×${bonus.mult.toFixed(2)} for ${esc(bonus.ids.map((id) => MODS[id].label.toLowerCase()).join(" + "))}</span>`;
    const combo = test.committed && !test.died ? comboOf(test.mods) : null;
    if (combo) badges += `<span class="pb">✦ ${esc(combo.name)} cleared</span>`;
    if (change?.rankUp) badges += `<span class="rankup">Now ${esc(change.rankAfter.rank.name)}</span>`;
    const levelUp = change && change.levelAfter.level > change.levelBefore.level;
    if (change?.xp) badges += `<span class="xp" title="${esc((change.xpParts || []).map(([l, x]) => `${l} ${x}`).join(" · "))}">+${change.xp} XP</span>`;
    if (levelUp) badges += `<span class="pb">Level ${change.levelAfter.level}</span>`;
    if (test.gated) sub = `Accuracy gate: down to ${r.acc.toFixed(1)}% at word ${n}, under your ${test.gate}%. Esc for the same words again, Tab for fresh ones.`;
    else if (test.ladder) {
      const l = test.ladder;
      sub = !l.left.length ? `Ladder cleared: all ${l.retired.length} words retired in ${l.round} rounds.` : `${l.retired.length} retired, ${l.left.length} still climbing after ${l.round} rounds (${l.left.map((x) => x.word).join(", ")}).`;
    }
    let note = "", more = ""; // note: what matters now; more: tucked under Details
    if (test.duo && test.committed && test.duo.rule !== "sync") {
      const d = test.duo, sum = relaySummary(test.keys, r.secs, { rule: d.rule, turn: d.turn }), [a, b] = sum.players;
      const pl = (n, w) => `${n} ${n === 1 ? w : w + "s"}`;
      note += relayStrip(sum, d.names, r.secs);
      const lead = d.rule === "split" ? `Split keyboard: ${esc(d.names[0])} typed ${Math.round((sum.segs[0].share || 0) * 100)}% of the keys` : `${pl(sum.segs.length, "spell")} at the keys`;
      note += `<div class="note">${lead}: ${esc(d.names[0])} ${Math.round(a.wpm)} wpm at ${a.acc.toFixed(1)}%, ${esc(d.names[1])} ${Math.round(b.wpm)} wpm at ${b.acc.toFixed(1)}%.${sum.dropped != null ? ` <span class="blot">●</span> ${esc(d.names[sum.segs[sum.dropped].p])} dropped it (${pl(sum.segs[sum.dropped].slips, "slip")} in ${d.rule === "split" ? "their half" : "one spell"}).` : " Nobody dropped it."}</div>`;
    }
    if (test.blind && test.committed) note += `<div class="note">The reveal: ${r.errors ? `${r.errors} ${r.errors === 1 ? "slip" : "slips"} you didn't see${marks ? `, ${marks} ${marks === 1 ? "word" : "words"} left wrong` : ""}` : "not one slip, and you couldn't even see"}.</div>`;
    if (test.press?.by != null && test.committed && !test.died) { const d = test.press.by - r.secs; note += `<div class="note">${d >= 0 ? `Made the print run with ${Math.round(d)}s to spare.` : `Missed the print run by ${Math.ceil(-d)}s. The editor is not happy.`}</div>`; }
    if (test.dl && test.committed) { const late = test.keys.filter((k) => k.space && k.missed && k.w != null && test.typed[k.w] !== test.targets[k.w]).length; if (late) more += `<div class="note">Deadline at ${test.dl.pace} wpm: ${late} ${late === 1 ? "word" : "words"} went out unfinished or wrong.</div>`; }
    if (change?.xpParts?.length > 1) more += `<div class="note">${esc(change.xpParts.map(([l, x]) => `${l} +${x}`).join(" · "))}</div>`;
    if (change?.isBest) toast(`New personal best · ${bestLabel(change.key)}: ${change.previous ? `${bestWas(change.previous)} → ` : ""}${test.survival ? `${n} words` : score(r.wpm, r.acc).toFixed(1)}`, "pb");
    if (levelUp) toast(`Level ${change.levelAfter.level}! ${change.levelAfter.need - change.levelAfter.into} XP to the next.`, "lv");
    // headlines earned, as clippings; and anything they (or a level) unlock for the desk
    let clips = "";
    if (change?.feats?.length) {
      // the first three on the band, the rest waiting in the scrapbook; toasts only when there are a couple
      change.feats.slice(0, 3).forEach((e) => {
        const f = featById(e.id), head = headline(e.id, e);
        clips += `<div class="clip"><small>Extra! Extra!</small><b>${esc(head)}</b><span>${esc(f.dek)}</span></div>`;
      });
      if (change.feats.length > 3) clips += `<a class="clip more" href="#stats"><small>And</small><b>${change.feats.length - 3} more ${change.feats.length - 3 === 1 ? "story" : "stories"}</b><span>In your scrapbook, on the Stats page.</span></a>`;
      if (change.feats.length <= 2) change.feats.forEach((e) => toast(`EXTRA! ${headline(e.id, e)}`, "lv"));
      else toast(`EXTRA! ${change.feats.length} headlines from one galley.`, "lv");
    }
    if (change) {
      const unlocked = newlyUnlocked({ level: change.levelBefore.level, feats: change.featsBefore, rows: rowsDone(change.typecaseBefore || {}) }, { level: change.levelAfter.level, feats: state.feats, rows: rowsDone(state.typecase || {}) });
      if (unlocked.length) toast(`Unlocked for your desk: ${unlocked.map((u) => u.label).join(", ")}. Settings → Desk.`, "pb");
    }
    // a piece of type for the case
    if (change?.sort) {
      const rare = rarity(change.sort) === "rare";
      clips = `<a class="clip sortclip${rare ? " rare" : ""}" href="#stats"><small>${rare ? "Rare sort!" : "For the type case"}</small><b class="sortpiece">${esc(change.sort)}</b><span>${rare ? "One of the rare ones. " : ""}A perfect galley drops a piece of type. Collect a row to unlock something.</span></a>` + clips;
      if (rare) toast(`A rare piece of type: '${change.sort}'. Into the case it goes.`, "lv");
    }
    const from = test.source.from;
    if (test.raceOut) {
      const o = test.raceOut, name = test.racer.who, Name = name[0].toUpperCase() + name.slice(1);
      const head = o.words != null
        ? (o.words > 0 ? `Outlasted ${name} by ${o.words} ${o.words === 1 ? "word" : "words"}` : o.words < 0 ? `${-o.words} ${o.words === -1 ? "word" : "words"} short of ${name}` : `Level with ${name}`)
        : !Number.isFinite(o.lead) ? `Left ${name} behind`
        : Math.abs(o.lead) < 0.05 ? `Dead level with ${name}` : o.lead > 0 ? `Beat ${name} by ${o.lead.toFixed(1)}s` : `${Name} won by ${(-o.lead).toFixed(1)}s`;
      badges += `<span class="${(o.words ?? o.lead) > 0 ? "pb" : "rankup"}">${head}</span>`;
      if (o.words == null) more += `<div class="note">${test.racer.same ? "The ghost is that run, keystroke for keystroke." : "The ghost runs at your best's pace in characters, on these words."} It races to the line; bests still go by score.</div>`;
    }
    if (from && test.committed) {
      const c = compare({ wpm: r.wpm, acc: test.died ? r.acc : r.acc }, from, score), who = from.name || "them";
      const head = c.result === "win" ? `You beat ${esc(who)} by ${c.diff.toFixed(1)}` : c.result === "loss" ? `${esc(from.name || "They")} ${from.name ? "wins" : "win"} by ${(-c.diff).toFixed(1)}` : `Dead heat with ${esc(who)}`;
      badges += `<span class="${c.result === "win" ? "pb" : "rankup"}">${head}</span>`;
      note += `<div class="note">You ${c.mine.toFixed(1)} (${Math.round(r.wpm)} wpm, ${r.acc.toFixed(1)}%) · ${esc(from.name || "Them")} ${c.theirs.toFixed(1)} (${Math.round(from.wpm)} wpm, ${from.acc.toFixed(1)}%)</div>`;
    }
    if (test.source.kind === "daily" && test.committed) {
      const today = earlierDailies.filter((x) => x.day === test.source.day);
      const firstToday = today.length ? today[today.length - 1] : null;
      const official = firstToday || { score: score(r.wpm, r.acc) };
      const past = earlierDailies.filter((x) => x.day !== test.source.day);
      const firsts = new Map(); for (const x of past) firsts.set(x.day, x); // recent is newest first, so the last one kept per day is that day's first
      const best = Math.max(0, ...[...firsts.values()].map((x) => x.score));
      more += `<div class="note">${firstToday ? `A retry: today's daily stays at your first attempt, ${official.score.toFixed(1)}.` : "Your first attempt today, so this is the one that counts."}${firsts.size ? ` Your best daily is ${best.toFixed(1)} over ${firsts.size} ${firsts.size === 1 ? "day" : "days"}.` : ""}</div>`;
      if (!firstToday && firsts.size && official.score > best) badges += `<span class="pb">Best daily yet</span>`;
    }
    if (change?.pp != null) {
      const gain = change.ppAfter - change.ppBefore;
      more += `<div class="note">${change.inTop ? `Total ${fmtPp(change.ppAfter)} PP (+${gain.toFixed(1)}).` : `Total ${fmtPp(change.ppAfter)} PP. This one didn't make your top 100.`}</div>`;
    } else if (change && test.source.kind === "normal" && !change.rankAfter.rank && !test.code && !test.survival) more += `<div class="note">Galleys of 15 words or more earn PP, and PP earns a rank.</div>`;
    // so close: within 5% (or 2 points) of a best you didn't beat
    if (change && !change.isBest && change.previous && !test.survival && change.previous.words == null) {
      const gap = change.previous.score - score(r.wpm, r.acc);
      if (gap > 0 && gap <= Math.max(2, change.previous.score * 0.05)) note += `<div class="note close">Just ${gap.toFixed(1)} short of your best (${change.previous.score.toFixed(1)}).</div>`;
    }
    // the idea that matters most here, said once, the first time speed cost you
    if (test.committed >= 10 && !test.survival && !test.code && r.acc < 95 && r.wpm > 0 && !seen("accHint")) {
      markSeen("accHint");
      note += `<div class="note hint">Speed isn't everything here: score is wpm × accuracy². At 100% this galley would have scored ${Math.round(r.wpm)}; at ${r.acc.toFixed(1)}% it scored ${score(r.wpm, r.acc).toFixed(1)}. Slow down a touch and it goes up.</div>`;
    }
    const coach = test.committed && !test.race ? coachFor(r, no) : null;
    if (coach) note += `<div class="note coach"><b>Coach</b> ${esc(coach.text)} <button type="button" class="linkbtn" id="coachGo">${esc(coach.action.label)}</button></div>`;
    if (!test.committed) note = `<div class="note">Nothing finished, so this one wasn't saved.</div>`, more = "";
    if (test.race) badges += `<span class="rankup" id="racePlace">Waiting for the others…</span>`;
    const dnf = test.marathon && !test.marathon.finished;
    const seal = clean && n >= 10 && !test.survival && !dnf ? (combo ? combo.name : "Perfect") : (test.survival || (test.marathon && !dnf)) && change?.isBest && n >= 10 ? "New best" : "";
    const modChips = test.mods.length || test.sudden ? `<div class="modchips" aria-label="Modifiers">${[...(test.sudden ? ["sudden"] : []), ...test.mods].map((id) => `<i title="${esc(MODS[id].label)}">${MODS[id].short}</i>`).join("")}</div>` : "";
    const flourish = seal === "Perfect" ? flourishFor(test.lastResult?.id || String(no)) : "";
    // A perfect galley (or a survival best) prints the stamp in gold instead of adding a separate badge
    if (seal) {
      stamp.cls += " gold";
      if (combo && seal === combo.name) stamp.small = `✦ ${esc(combo.name)} · perfect`;
      else if (seal === "New best") stamp.small += " · new best";
      stamp.aria += seal === "New best" ? ", a new best" : `, ${seal === "Perfect" ? "perfect" : seal + ", perfect"}`;
    }
    doneBand.innerHTML = `<div class="wrap doneIn">
      <div><div class="eyebrow">Galley ${no} · finished</div>
        <div class="dtitle">${esc(what)} in ${r.secs.toFixed(1)}s</div>
        <div class="dsub">${esc(sub)}</div>${badges ? `<div>${badges}</div>` : ""}${note}${clips ? `<div class="clips">${clips}</div>` : ""}
        <details class="more" id="doneMore"${more ? "" : " hidden"}><summary>Details</summary><div class="morebody">${more}</div></details></div>
      <div class="stamps">${flourish}<div class="stampcol"><div class="stamp${stamp.cls}" role="img" aria-label="${esc(stamp.aria)}"><b>${stamp.big}</b><span>${stamp.small}</span></div>${modChips}</div></div>
    </div>`;
    if (coach) $("#coachGo").onclick = () => runCoach(coach);
    doneBand.hidden = false;
    doneBand.classList.remove("slam"); void doneBand.offsetWidth; doneBand.classList.add("slam");
    setTimeout(() => playThunk(cfg.bell), 230);
    if ((test.source.kind === "daily" || test.source.kind === "dsurv") && test.committed && accountsEnabled && !user) {
      doneBand.querySelector(".doneIn > div").insertAdjacentHTML("beforeend", `<div class="note">Sign in to put your daily on the board.</div>`);
    }
    window.scrollTo(0, 0);
    if (change?.rankUp) { const t = test; setTimeout(() => { if (test === t && statsView.hidden) ceremony(change); }, 900); }
  }
  // The Details box under the finish band, for notes that arrive later (boards, PP)
  function moreBox() { const d = $("#doneMore"); if (!d) return null; d.hidden = false; return d.querySelector(".morebody"); }
  // The coach speaks at most every third galley, and doesn't repeat a note within ten.
  function coachFor(r, no) {
    let log = { last: -Infinity, ids: {} };
    try { log = { ...log, ...JSON.parse(localStorage.getItem("retype-coach") || "{}") }; } catch { /* fine */ }
    if (no - log.last < 3) return null;
    const skip = Object.entries(log.ids).filter(([, at]) => no - at < 10).map(([id]) => id);
    const c = coachNote({
      recent: state.recent, slips: slipProfile(state.recent), last: r, cfg, skip,
      rhythms: state.recent.slice(0, 5).map((x) => rhythmScore(packedTimes(x.keys))),
      weakCount: drillPool(state.weak, { only: drillWords() }).length
    });
    if (!c) return null;
    log.last = no; log.ids[c.id] = no;
    try { localStorage.setItem("retype-coach", JSON.stringify(log)); } catch { /* fine */ }
    return c;
  }
  function runCoach(c) {
    const a = c.action;
    if (a.set) {
      Object.assign(cfg, a.set); saveSettings(cfg); applyDisplay();
      toast(a.set.gate ? `Accuracy gate on at ${a.set.gate}%.` : a.set.ghost === "pacer" ? `Pacer on at ${a.set.pace} wpm.` : a.set.metronome ? `Metronome on at ${a.set.pace} wpm.` : a.set.lookahead ? `Look-ahead set to ${a.set.lookahead} words.` : "Done.");
      nextFromResults();
    } else if (a.drill) {
      cfg.drill = a.drill.drill; saveSettings(cfg);
      newTest({ kind: "drill", ...a.drill });
    }
  }
  const seen = (k) => { try { return !!localStorage.getItem("retype-seen-" + k); } catch { return true; } };
  const markSeen = (k) => { try { localStorage.setItem("retype-seen-" + k, "1"); } catch { /* fine */ } };
  // A small mark of approval on a perfect galley, a different one each time (chosen by the galley)
  function flourishFor(id) {
    let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    const marks = [
      `<div class="flourish ring" aria-hidden="true"></div>`,
      `<div class="flourish okprint" aria-hidden="true">OK to print</div>`,
      `<div class="flourish fist" aria-hidden="true">☞</div>`,
      `<div class="flourish reg" aria-hidden="true"><svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="11" fill="none" stroke="currentColor" stroke-width="2"/><path d="M20 2v36M2 20h36" stroke="currentColor" stroke-width="2"/></svg></div>`,
      `<div class="flourish stet" aria-hidden="true">stet</div>`,
      `<div class="flourish aster" aria-hidden="true">⁂</div>`
    ];
    return marks[h % marks.length];
  }
  // Promoted: a moment of its own, with a front page to keep
  function ceremony(change) {
    const rk = change.rankAfter.rank, next = change.rankAfter.next;
    const quips = ["The corner office is looking smaller already.", "The newsroom stands. Some of it, anyway.", "Your name, in slightly bigger type.", "Celebrations are planned, then cancelled for deadlines.", "Pencils are sharpened in your honour."];
    const el = document.createElement("div"); el.className = "ceremony"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", `Promoted to ${rk.name}`);
    el.innerHTML = `<div class="cpage"><div class="cmast">The Corratype · Extra</div><div class="crule"></div>
      <div class="ckicker">Promotion</div><h2>${esc(boardName || (user?.name || "").split(" ")[0] || "Local typist")} named ${esc(rk.name)}</h2>
      <p>${esc(quips[Math.floor(change.ppAfter) % quips.length])}</p>
      <div class="cfacts"><span><b>${Math.round(change.ppAfter).toLocaleString("en-IE")}</b> PP</span>${next ? `<span>Next: <b>${esc(next.name)}</b> at ${next.min.toLocaleString("en-IE")} PP</span>` : `<span>The top of the masthead.</span>`}</div>
      <div class="sactions"><button type="button" class="go" id="cerShare">Save the front page</button><button type="button" class="go primary" id="cerOk">Carry on <kbd>enter</kbd></button></div></div>`;
    document.body.appendChild(el);
    playBell(cfg.bell);
    const close = () => { el.remove(); removeEventListener("keydown", onKey, true); removeEventListener("hashchange", close); closeCeremony = null; };
    closeCeremony?.(); closeCeremony = close;
    addEventListener("hashchange", close); // going anywhere else puts it away
    const onKey = (e) => { if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); close(); } };
    addEventListener("keydown", onKey, true);
    el.querySelector("#cerOk").onclick = close;
    el.querySelector("#cerShare").onclick = () => downloadCard(drawRankCard({ name: boardName || "Local typist", rank: rk.name, pp: change.ppAfter, next, date: stampDate() }), `retype-${rk.name.toLowerCase().replace(/\W+/g, "-")}.png`);
    el.querySelector("#cerOk").focus();
  }
  function finishReceipt(r) {
    receipt.insertAdjacentHTML("beforeend", `<div class="dash"></div>
      <div class="r"><span>KEYS</span><span>${r.keys}</span></div>
      <div class="r"><span>MISSES</span><span>${r.errors}</span></div>
      <div class="r"><span>WPM</span><span>${Math.round(r.wpm)}</span></div>
      <div class="r total"><span>ACCURACY</span><span>${r.acc.toFixed(1)}%</span></div>
      ${test.marathon ? `<div class="r"><span>${test.marathon.finished ? "FINISH" : "DNF AT"}</span><span>${test.marathon.finished ? fmtTime(r.secs) : fmtKm(test.marathon.off[test.committed] ?? test.marathon.covered).toUpperCase()}</span></div>` : ""}
      <div class="dash"></div>
      ${test.code
        ? `<div class="ticket"><small>** WHAT IT DOES **</small></div><div class="rtext">${esc(test.snippet.explain)}</div>
          <div class="dash"></div><div class="ticket"><small>** OUTPUT **</small></div><div class="rpre">${esc(test.snippet.output)}</div>`
        : `${test.survival ? `<div class="r"><span>LIVES LEFT</span><span>${test.lives}/${test.opts.surv.lives}</span></div><div class="dash"></div>${test.died ? `<div class="ticket"><small>** TRANSACTION TERMINATED **</small></div><div class="dash"></div>` : ""}` : ""}${test.quote && (test.quote.by || test.quote.source) ? `<div class="rtext attr">- ${esc([test.quote.by, test.quote.source].filter(Boolean).join(", "))}</div><div class="dash"></div>` : ""}<div class="ticket"><small>** NEXT TICKET **</small><b>${r.weak.length ? esc(r.weak.slice(0, 5).map((w) => w.word).join(" · ")) : "nothing to practise"}</b></div>`}
      <div class="barcode"></div>`);
    receipt.classList.add("done");
    receipt.scrollTop = 0;
  }

  const statBlock = (r, extra) => `<div class="big">
      <div class="stat hero circled"><label>Accuracy</label><b>${r.acc.toFixed(1)}%</b></div>
      <div class="stat hero"><label>WPM</label><b>${Math.round(r.wpm)}</b></div>${extra}
      <div class="stat"><label>Errors</label><b>${r.errors}</b></div>
      <div class="stat"><label>Time</label><b>${r.secs.toFixed(1)}s</b></div>
    </div>
    <div class="panel"><h2>Speed</h2><div class="legend" id="legend"></div><div class="chart" id="chart"></div></div>`;
  const challengeCard = () => {
    const ok = test.code || test.quote || ((test.source.kind === "normal" || test.source.kind === "challenge" || test.source.kind === "daily") && !test.flow && !test.survival && !test.marathon);
    if (!ok || !test.committed) return "";
    let name = "";
    try { name = localStorage.getItem("retype-name") || ""; } catch { /* fine */ }
    if (!name && user?.name) name = user.name.split(" ")[0];
    return `<div class="card"><h3>Challenge a friend</h3><p>A link to these exact ${test.code ? "lines" : "words"}, with your score to beat.</p>
      <label class="h" for="chName" style="font-size:12px;color:var(--desk-muted)">Your name on the link (optional)</label>
      <input id="chName" class="chin" maxlength="20" value="${esc(name)}" placeholder="Anonymous">
      <button class="go" id="btnChallenge">Copy link</button><input id="chLink" class="chin" readonly hidden aria-label="Challenge link"></div>`;
  };
  const shareCard = `<div class="card"><h3>Share card</h3><p>This galley's receipt as an image, stamp and all.</p><button class="go share" id="btnShare">Save image</button></div>`;
  const rowsFor = (items, head, cells) => items.length ? `<div class="row head">${head}</div>` + items.map(cells).join("") : "";

  // Marathon: one bar per kilometre (the fatigue chart), then the halves and the extremes
  function marathonPanel(m) {
    const sp = m.splits || [];
    if (!sp.length) return `<div class="panel splits"><h2>Splits</h2><div class="empty">Not a kilometre yet. Each one is 1,000 characters.</div></div>`;
    const W = 640, H = 150, L = 34, R = 8, T = 10, B = 22, n = sp.length;
    const top = Math.max(...sp.map((x) => x.wpm)), step = [10, 20, 25, 50, 100, 250, 500, 1000].find((s) => (top * 1.1) / s <= 5) || 2000, maxV = Math.ceil((top * 1.1) / step) * step;
    const avg = (sp[sp.length - 1].km * MARATHON.km) / 5 / (sp[sp.length - 1].at / 60);
    const shape = paceShape(sp);
    const Y = (v) => T + (1 - Math.min(v, maxV) / maxV) * (H - T - B);
    let prev = 0, bars = "";
    const totalKm = sp[sp.length - 1].km, X = (km) => L + (km / totalKm) * (W - L - R);
    sp.forEach((x, i) => {
      const cls = shape && n > 2 && x === shape.fastest ? " fast" : shape && n > 2 && x === shape.slowest ? " slow" : "";
      const x0 = X(prev) + 1, x1 = X(x.km) - 1;
      bars += `<rect class="sb${cls}" x="${x0.toFixed(1)}" y="${Y(x.wpm).toFixed(1)}" width="${Math.max(1, x1 - x0).toFixed(1)}" height="${(Y(0) - Y(x.wpm)).toFixed(1)}"><title>${i === n - 1 && x.km % 1 ? "to the line" : `km ${Math.round(x.km)}`}: ${fmtTime(x.secs)}, ${Math.round(x.wpm)} wpm</title></rect>`;
      prev = x.km;
    });
    let grid = "";
    for (let v = 0; v <= maxV; v += step) grid += `<line class="cg" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"></line><text class="cy" x="${L - 6}" y="${Y(v) + 4}">${v}</text>`;
    const every = totalKm > 25 ? 5 : totalKm > 8 ? 2 : 1;
    for (let k = every; k <= totalKm; k += every) grid += `<text class="cx" x="${X(k)}" y="${H - 6}">${k}</text>`;
    grid += `<line class="savg" x1="${L}" x2="${W - R}" y1="${Y(avg)}" y2="${Y(avg)}"><title>Average ${Math.round(avg)} wpm</title></line>`;
    const halfWpm = (t) => (totalKm * MARATHON.km) / 2 / 5 / (t / 60);
    const row = (label, time, wpm) => `<div class="row"><span class="wd">${label}</span><span></span><span class="n">${time}</span><span class="n">${Math.round(wpm)}</span></div>`;
    const half = shape ? row("first half", fmtTime(shape.first), halfWpm(shape.first))
      + row(`second half · ${Math.abs(shape.fade) < 1 ? "even" : shape.negative ? "negative split" : `${shape.fade.toFixed(0)}% slower`}`, fmtTime(shape.second), halfWpm(shape.second)) : "";
    const ext = shape && n > 2 ? row(`quickest · km ${Math.round(shape.fastest.km)}`, fmtTime(shape.fastest.secs), shape.fastest.wpm) + row(`slowest · km ${Math.round(shape.slowest.km)}`, fmtTime(shape.slowest.secs), shape.slowest.wpm) : "";
    return `<div class="panel splits wide"><h2>Splits</h2><p>Pace over each kilometre (1,000 characters), so you can see where it faded. The dashed line is your average, ${Math.round(avg)} wpm.</p>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Words per minute over each kilometre">${grid}${bars}</svg>
      ${half || ext ? `<div class="row head"><span></span><span></span><span>time</span><span>wpm</span></div>${half}${ext}` : ""}</div>`;
  }
  function wordResults(r, no) {
    const maxW = Math.max(...r.weak.map((w) => w.score), 0.001), maxP = Math.max(...r.pairs.map((p) => p.score), 0.001);
    const weakRows = rowsFor(r.weak, `<span>word</span><span>err</span><span>ms/key</span><span></span>`,
      (w) => `<div class="row"><span class="wd">${esc(w.word)}${w.occ > 1 ? ` <small>×${w.occ}</small>` : ""}</span><span class="e ${w.errs ? "" : "zero"}">${w.errs}</span><span class="n">${w.med != null ? Math.round(w.med) : "–"}</span><span class="bar"><i style="width:${(w.score / maxW) * 100}%"></i></span></div>`)
      || `<div class="empty">Clean galley. Nothing flagged as weak.</div>`;
    const pairRows = rowsFor(r.pairs, `<span>pair</span><span>err</span><span>median</span><span></span>`,
      (p) => `<div class="row"><span class="wd">${esc(p.bg[0])} → ${esc(p.bg[1])}</span><span class="e ${p.errs ? "" : "zero"}">${p.errs}</span><span class="n">${p.med != null ? Math.round(p.med) + "ms" : "–"}</span><span class="bar"><i style="width:${(p.score / maxP) * 100}%"></i></span></div>`)
      || `<div class="empty">Not enough letter pairs yet.</div>`;
    const drill = pairDrill(r.pairs.map((p) => p.bg), { rand: mulberry32(randomSeed()), list: cfg.list === "200" ? "1k" : cfg.list });
    // rhythm, hesitations, slip types, and the sprint split
    const rh = rhythmScore(liveTimes(test.keys));
    const slipsNow = classify(test.keys, test.targets);
    const slipCount = {}; for (const x of slipsNow) slipCount[x.type] = (slipCount[x.type] || 0) + 1;
    const slipRows = Object.entries(slipCount).sort((a, b) => b[1] - a[1]);
    const maxS = Math.max(1, ...slipRows.map(([, n]) => n));
    const slipPanel = `<div class="panel"><h2>Slip types</h2><p>What kind of mistake each one was (the first wrong key of each run).</p>${slipRows.length
      ? `<div class="row head"><span>slip</span><span>n</span><span></span><span></span></div>` + slipRows.map(([t, n]) => `<div class="row"><span class="wd">${esc(SLIPS[t].label)}</span><span class="e">${n}</span><span class="n"></span><span class="bar"><i style="width:${(n / maxS) * 100}%"></i></span></div>`).join("")
        + (slipRows[0][0] !== "other" ? `<button type="button" class="linkbtn" id="btnSlipDrill" data-slip="${slipRows[0][0]}">Drill ${esc(SLIPS[slipRows[0][0]].label)}</button>` : "")
      : `<div class="empty">No slips to sort.</div>`}</div>`;
    const h = r.hesitation, maxH = Math.max(1, ...r.hesitations.map((x) => x.ms));
    const hesPanel = `<div class="panel"><h2>Hesitations</h2><p>Pauses before a word's first letter, over ${Math.round(h.bar)}ms. That's usually reading time, not finger time.</p>${r.hesitations.length
      ? `<div class="row head"><span>before</span><span></span><span>pause</span><span></span></div>` + r.hesitations.map((x) => `<div class="row"><span class="wd">${esc(x.word)}</span><span class="e zero"></span><span class="n">${Math.round(x.ms)}ms</span><span class="bar"><i style="width:${(x.ms / maxH) * 100}%"></i></span></div>`).join("")
        + `<div class="sub">${h.count} of ${h.of} words, about ${h.lost.toFixed(1)}s in all.${cfg.lookahead === "all" && h.count >= 3 ? ` <button type="button" class="linkbtn" id="btnLookahead">Try look-ahead at 3 words</button>` : ""}</div>`
      : `<div class="empty">No stalls between words.</div>`}</div>`;
    const sp = test.sprint ? splitStretches(test.keys, test.targets, test.typed, test.sprint.len) : null;
    const fmtW = (x) => (x.wpm == null ? "–" : Math.round(x.wpm)), fmtA = (x) => (x.acc == null ? "–" : x.acc.toFixed(1) + "%");
    const sprintPanel = sp ? `<div class="panel"><h2>Sprints and easy stretches</h2><p>${sp.sprint.wpm != null && sp.easy.wpm ? `Flat out you were ${Math.round(((sp.sprint.wpm / sp.easy.wpm) - 1) * 100)}% quicker than easy${sp.sprint.acc != null && sp.easy.acc != null ? (Math.abs(sp.easy.acc - sp.sprint.acc) < 0.05 ? ", with no loss of accuracy" : `, at ${Math.abs(sp.easy.acc - sp.sprint.acc).toFixed(1)} points ${sp.easy.acc > sp.sprint.acc ? "less" : "more"} accuracy`) : ""}.` : "How the two kinds of stretch compared."}</p>
      <div class="row head"><span></span><span></span><span>wpm</span><span>accuracy</span></div>
      <div class="row"><span class="wd">flat out</span><span></span><span class="n">${fmtW(sp.sprint)}</span><span class="n">${fmtA(sp.sprint)}</span></div>
      <div class="row"><span class="wd">easy</span><span></span><span class="n">${fmtW(sp.easy)}</span><span class="n">${fmtA(sp.easy)}</span></div></div>` : "";
    const modeLabel = test.marathon ? (distanceByChars(test.marathon.distance)?.name || "marathon").toLowerCase() : cfg.mode === "words" ? `${cfg.words}-word` : cfg.mode === "time" ? `${cfg.time}-second` : cfg.mode === "survival" ? `${cfg.words}-word` : "flow";
    const splitsPanel = test.marathon ? marathonPanel(test.marathon) : "";
    const q = test.quote;
    const canReport = q && q.community && !shared.has(q.id);
    const quotePanel = q ? `<div class="panel"><h2>The quote</h2><p class="quoteblock">${esc(q.text)}</p>${q.by || q.source ? `<div class="quoteby">- ${esc([q.by, q.source].filter(Boolean).join(", "))}${q.community && q.name ? ` · added by ${esc(q.name)}` : ""}</div>` : ""}
      <div class="qpanelacts">${heartBtn(q, "favRes")}</div>
      ${canReport ? `<div class="qreport" id="qrep"><button type="button" class="linkbtn" id="qrepOpen">Report this quote</button></div>` : ""}</div>` : "";
    const keepable = q && q.shared && !myQuotes.some((x) => x.text.toLowerCase() === q.text.toLowerCase());
    const host = room && room.data?.host === myUid();
    const raceCards = test.race ? `<div class="card"><h3>${host ? "Rematch" : "Back to the room"}</h3><p>${host ? "Same room, same players, new words, as soon as everyone's done." : "See the standings, and you're in the next race when the host starts it."}</p>${host ? `<button class="go primary" id="btnRematch">Rematch</button>` : ""}<button class="go${host ? "" : " primary"}" id="btnRoom">Room ${esc(test.race.code)} <kbd>tab</kbd></button></div>` : "";
    const nextCard = test.race ? raceCards : q
      ? `<div class="card"><h3>Next quote</h3><p>Another ${cfg.quoteLen === "any" ? "" : cfg.quoteLen + " "}quote at random.</p><button class="go" id="btnNext">Start <kbd>tab</kbd></button></div>
         <div class="card"><h3>Type it again</h3><p>The same quote, now you know where it bites.</p><button class="go" id="btnAgain">Start <kbd>esc</kbd></button></div>
         ${keepable ? `<div class="card"><h3>Keep this quote</h3><p>Add it to your own quotes.</p><button class="go" id="btnKeep">Add to yours</button></div>` : ""}`
      : `<div class="card"><h3>Next galley</h3><p>${test.source.kind === "duo" ? "Another relay, same two, fresh words." : test.source.kind === "drill" ? "Another drill, built from your weak words as they stand now." : test.survival ? `Another survival run, ${esc(survivalLabel(test.opts.surv))}.` : `A fresh ${modeLabel} galley.`}</p>
          <button class="go" id="btnNext">Start <kbd>tab</kbd></button></div>`;
    during.hidden = true; after.hidden = false;
    after.innerHTML = `
      <div class="sheet">
        ${test.race ? `<div class="panel"><h2>Race ${test.race.round} · room ${esc(test.race.code)}</h2><div id="raceTable"></div></div>` : ""}
        ${quotePanel}
        ${statBlock(r, `<div class="stat"><label>Best streak</label><b>${r.best}</b></div><div class="stat"><label>Fixes</label><b>${r.corrections}</b></div><div class="stat" title="How even your typing was, second by second, 0 to 100"><label>Rhythm</label><b>${rh == null ? "–" : Math.round(rh)}</b></div>`)}
        ${sprintPanel ? `<div class="panels">${sprintPanel}</div>` : ""}
        ${splitsPanel ? `<div class="panels">${splitsPanel}</div>` : ""}
        <div class="panels">
          <div class="panel"><h2>Weak words</h2><p>Errors, plus how much slower than your median you typed them.</p>${weakRows}</div>
          <div class="panel"><h2>Slow letter pairs</h2><p>Time from one letter to the next. Your median is ${Math.round(r.globalMed)}ms a key.</p>${pairRows}</div>
        </div>
        <div class="panels">${slipPanel}${hesPanel}</div>
      </div>
      <div class="cards">
        <div class="card"><h3>Practise weak words</h3><p>A short galley of only this galley's flagged words, three of each.</p>
          <button class="go primary" id="btnPractice" ${r.weak.length ? "" : "disabled"}>Start <kbd>enter</kbd></button></div>
        ${test.source.kind === "drill" ? "" : `<div class="card"><h3>Drill them</h3><p>Drills mode: a galley where your slow and mistyped words, from this galley and every one before, turn up more often.</p>
          <button class="go" id="btnMix">Start drill</button></div>`}
        <div class="card"><h3>Drill slow pairs</h3><p>${drill ? `30 words built around ${esc(drill.pairs.join(", "))}.` : "Needs a few more slow pairs first."}</p>
          <button class="go" id="btnDrill" ${drill ? "" : "disabled"}>Start drill</button></div>
        ${nextCard}
        ${ghostCard()}${shareCard}${challengeCard()}
      </div>
      <div class="foot">${r.keys} keystrokes timed. Latencies after a pause, a correction or a gap over 2s are left out.</div>`;
    drawResultChart(r);
    $("#btnPractice").onclick = () => newTest({ kind: "practice", words: shuffleSpread(r.weak.flatMap((w) => [w.word, w.word, w.word]), mulberry32(randomSeed())), label: `Practice · ${r.weak.length} weak words ×3` });
    $("#btnMix")?.addEventListener("click", () => { cfg.drill = "weak"; saveSettings(cfg); newTest({ kind: "drill" }); });
    $("#btnSlipDrill")?.addEventListener("click", (e) => { cfg.drill = "slips"; saveSettings(cfg); newTest({ kind: "drill", drill: "slips", slip: e.currentTarget.dataset.slip }); });
    $("#btnLookahead")?.addEventListener("click", (e) => { cfg.lookahead = 3; saveSettings(cfg); e.currentTarget.replaceWith("Look-ahead set to 3 words (change it in Settings)."); });
    $("#btnDrill").onclick = () => { if (drill) newTest({ kind: "practice", words: drill.words, label: `Pair drill · ${drill.pairs.join(" ")}` }); };
    $("#btnNext")?.addEventListener("click", nextFromResults);
    $("#btnRoom")?.addEventListener("click", nextFromResults);
    $("#btnRematch")?.addEventListener("click", (e) => {
      const d = room?.data;
      if (d && d.state === "race" && !roundOver(roomView(d), room.api.serverNow())) { e.currentTarget.textContent = "Waiting for the others…"; return; }
      startRound({ ghosts: !!d?.ghosts });
    });
    $("#btnAgain")?.addEventListener("click", restart);
    if (test.race) drawRaceResults();
    if (q) {
      const wireHeart = () => $("#favRes").addEventListener("click", () => {
        favourite(q);
        $("#favRes").outerHTML = heartBtn(q, "favRes"); wireHeart();
      });
      wireHeart();
    }
    $("#qrepOpen")?.addEventListener("click", () => {
      const box = $("#qrep");
      if (!user) { box.innerHTML = `<span class="sub">Sign in to report a quote.</span><button type="button" class="go" id="qrepIn">Sign in</button>`; $("#qrepIn").onclick = signIn; return; }
      box.innerHTML = `<span class="sub">What's wrong with it?</span>${Object.entries(REPORT_REASONS).map(([k, l]) => `<button type="button" class="go" data-reason="${k}">${esc(l)}</button>`).join("")}<span class="sub" id="qrepMsg"></span>`;
      box.querySelectorAll("[data-reason]").forEach((b) => b.onclick = async () => {
        box.querySelectorAll("button").forEach((x) => { x.disabled = true; });
        try {
          const r = await cloud.reportQuote(q.id, b.dataset.reason);
          box.innerHTML = `<span class="sub">Thanks. ${r.hidden ? "It's been taken down until it's reviewed." : "It'll be looked at."}</span>`;
          if (r.hidden) refreshQuotes().catch(() => {});
        } catch (e) {
          $("#qrepMsg").textContent = e?.message?.replace(/^.*?: /, "") || "Couldn't send that.";
          box.querySelectorAll("button").forEach((x) => { x.disabled = false; });
        }
      });
    });
    $("#btnKeep")?.addEventListener("click", (e) => {
      const out = addQuotes(myQuotes, [q]);
      if (out.added) setMine(out.list);
      e.currentTarget.textContent = "Added"; e.currentTarget.disabled = true;
    });
    wireShare(r, no); wireChallenge(r); wireGhost();
  }

  function codeResults(r, no) {
    const tricky = test.targets.map((t, w) => ({ w, errs: test.werr[w], wrong: test.typed[w] !== t }))
      .filter((x) => x.errs > 0 || x.wrong).sort((a, b) => b.errs - a.errs).slice(0, 6);
    const maxE = Math.max(...tricky.map((x) => x.errs), 1), maxP = Math.max(...r.pairs.map((p) => p.score), 0.001);
    const lineRows = rowsFor(tricky, `<span>line</span><span>err</span><span></span><span></span>`,
      (x) => `<div class="row"><span class="wd">${test.lineNo[x.w]} · ${esc(test.targets[x.w].trim())}</span><span class="e">${x.errs}</span><span class="n"></span><span class="bar"><i style="width:${(x.errs / maxE) * 100}%"></i></span></div>`)
      || `<div class="empty">Clean script. Every line right first time.</div>`;
    const sym = (c) => (c === " " ? "␣" : c);
    const pairRows = rowsFor(r.pairs, `<span>pair</span><span>err</span><span>median</span><span></span>`,
      (p) => `<div class="row"><span class="wd">${esc(sym(p.bg[0]))} → ${esc(sym(p.bg[1]))}</span><span class="e ${p.errs ? "" : "zero"}">${p.errs}</span><span class="n">${p.med != null ? Math.round(p.med) + "ms" : "–"}</span><span class="bar"><i style="width:${(p.score / maxP) * 100}%"></i></span></div>`)
      || `<div class="empty">Not enough key pairs yet.</div>`;
    const cleanLines = test.targets.filter((t, w) => test.werr[w] === 0 && test.typed[w] === t).length;
    const nextTitle = SNIPPETS[(test.source.idx + 1) % SNIPPETS.length].title;
    const modeLabel = test.marathon ? (distanceByChars(test.marathon.distance)?.name || "marathon").toLowerCase() : cfg.mode === "words" ? `${cfg.words}-word` : cfg.mode === "time" ? `${cfg.time}-second` : cfg.mode === "survival" ? `${cfg.words}-word` : "flow";
    during.hidden = true; after.hidden = false;
    after.innerHTML = `
      <div class="sheet">
        ${statBlock(r, `<div class="stat"><label>Clean lines</label><b>${cleanLines}/${test.targets.length}</b></div>`)}
        <div class="panel"><h2>What it does</h2><p class="explain">${esc(test.snippet.explain)}</p>
          <h2>Output</h2><pre class="codebox">${esc(test.snippet.output)}</pre></div>
        <div class="panels">
          <div class="panel"><h2>Tricky lines</h2>${lineRows}</div>
          <div class="panel"><h2>Slow key pairs</h2><p>Symbols included. Your median is ${Math.round(r.globalMed)}ms a key.</p>${pairRows}</div>
        </div>
      </div>
      <div class="cards">
        <div class="card"><h3>Type it again</h3><p>Same script, now that you know where it bites.</p><button class="go primary" id="btnPractice">Start <kbd>enter</kbd></button></div>
        <div class="card"><h3>Next script</h3><p>${esc(nextTitle)}.</p><button class="go" id="btnNext">Start <kbd>tab</kbd></button></div>
        <div class="card"><h3>Back to words</h3><p>A ${modeLabel} galley.</p><button class="go" id="btnWords">Start</button></div>
        ${ghostCard()}${shareCard}${challengeCard()}
      </div>`;
    drawResultChart(r);
    $("#btnPractice").onclick = () => newTest({ ...test.source });
    $("#btnNext").onclick = fresh;
    $("#btnWords").onclick = () => newTest({ kind: "normal" });
    wireShare(r, no); wireChallenge(r); wireGhost();
  }

  function drawResultChart(r) {
    const d = chartData(test, r.secs), ctx = { targets: test.targets, code: test.code, lineNo: test.lineNo };
    lastChart = { box: $("#chart"), d, ctx };
    renderChart($("#chart"), $("#legend"), d, r, ctx);
  }
  function wireShare(r, no) {
    const btn = $("#btnShare");
    btn.onclick = () => {
      const rk = rankFrom(state.top);
      const cv = drawCard({
        galley: no, what: galleyWhat(), date: stampDate(), acc: r.acc, wpm: r.wpm, raw: r.raw, errors: r.errors,
        best: r.best, secs: r.secs, clean: r.errors === 0 && r.corrections === 0 && !test.died, rank: rk.rank?.name, grade: test.died ? null : grade(r.acc),
        pts: lastChart.d.pts, T: lastChart.d.T
      });
      downloadCard(cv, `retype-galley-${no}.png`);
      btn.textContent = "Saved";
      setTimeout(() => { if (btn.isConnected) btn.textContent = "Save image"; }, 2000);
    };
  }

  function wireChallenge(r) {
    const btn = $("#btnChallenge"); if (!btn) return;
    btn.onclick = async () => {
      const name = $("#chName").value.trim().slice(0, 20);
      try { localStorage.setItem("retype-name", name); } catch { /* fine */ }
      const from = { name, wpm: r.wpm, acc: r.acc };
      const c = test.code ? { mode: "code", snippet: test.snippet.id, from }
        : test.quote ? { mode: "quote", quote: test.quote, from }
        : { seed: test.seed, mode: test.opts.mode, length: test.opts.mode === "time" ? test.opts.length : test.targets.length, list: test.opts.list, punct: test.opts.punct, nums: test.opts.nums, sudden: test.opts.sudden, from };
      c.mods = test.mods; if (test.dl) c.deadline = test.dl.pace;
      const link = `${location.origin}${location.pathname}#c=${encodeChallenge(c)}`;
      const out = $("#chLink"); out.value = link; out.hidden = false;
      try { await navigator.clipboard.writeText(link); btn.textContent = "Link copied"; }
      catch { out.focus(); out.select(); btn.textContent = "Copy the link below"; }
      setTimeout(() => { if (btn.isConnected) btn.textContent = "Copy link"; }, 2500);
    };
  }

  /* ---------- duos on one keyboard ---------- */
  function duoSource() {
    return { kind: "duo", duo: { rule: RELAY.rules[cfg.duoRule] && !RELAY.rules[cfg.duoRule].online ? cfg.duoRule : "time", turn: RELAY.turns.includes(cfg.duoTurn) ? cfg.duoTurn : 10, clean: !!cfg.duoClean },
      opts: { mode: cfg.duoMode === "words" ? "words" : "time", length: cfg.duoLength || 60, list: cfg.list, punct: cfg.punct, nums: cfg.nums, sudden: false } };
  }

  /* ---------- daily and challenges ---------- */
  function dailySource() {
    const day = dayKey(Date.now());
    return { kind: "daily", day, seed: dailySeed(day), opts: { ...DAILY } };
  }
  function dailySurvSource() {
    const day = dayKey(Date.now());
    return { kind: "dsurv", day, seed: dailySurvSeed(day), opts: { mode: "survival", punct: false, nums: false, surv: { ...DAILY_SURV } } };
  }
  function challengeSource(c) {
    const m = { mods: c.mods || [], ...(c.deadline ? { deadline: c.deadline } : {}) };
    if (c.mode === "code") return { kind: "code", idx: SNIPPETS.findIndex((s) => s.id === c.snippet), from: c.from, ...m };
    if (c.mode === "quote") return { kind: "quote", quote: c.quote, from: c.from, ...m };
    return { kind: "challenge", seed: c.seed, from: c.from, ...m, opts: { mode: c.mode, length: c.length, list: c.list, punct: c.punct, nums: c.nums, sudden: c.sudden } };
  }

  /* ---------- stats page ---------- */
  function route() {
    // Lockout: nowhere else until the galley's done
    if (locked() && location.hash) { history.replaceState(null, "", location.pathname + location.search); lockNote(); return; }
    if (location.hash.startsWith("#c=")) {
      const c = decodeChallenge(location.hash.slice(3));
      history.replaceState(null, "", location.pathname + location.search);
      if (c) { newTest(challengeSource(c)); }
      else { notice = "That challenge link didn't work, so here's an ordinary galley."; newTest({ kind: "normal" }); }
    }
    const page = location.hash === "#stats" ? "stats" : location.hash === "#boards" ? "boards" : location.hash === "#quotes" ? "quotes" : location.hash === "#edition" ? "edition" : location.hash === "#annual" ? "annual" : location.hash === "#settings" ? "settings" : location.hash.startsWith("#room") ? "room" : null;
    // both pages draw into the same view; the typing view hides behind either
    statsView.hidden = !page; typingView.hidden = !!page;
    for (const id of ["openStats", "openBoards", "openQuotes", "openRoom", "openSettings"]) $("#" + id)?.classList.toggle("on", page === id.slice(4).toLowerCase() || (id === "openStats" && (page === "edition" || page === "annual")));
    const back = () => { location.hash = ""; };
    const boardHandlers = {
      signedIn: !!user,
      me: user?.uid, myCountry,
      load: cloud?.board ? (name, opts) => cloud.board(name, opts) : null,
      // where you are on a board (of one country, if given): your entry, then how many are above it
      place: cloud?.boardEntry && user ? async (name, order, country = "") => {
        const entry = await cloud.boardEntry(name, user.uid);
        if (!entry || entry[order] == null || (country && entry.country !== country)) return null;
        return { ...(await cloud.boardPlace(name, order, entry[order], country)), entry };
      } : null
    };
    if (page === "settings") {
      input.blur();
      if (!statsView.querySelector("#setFind")) { renderSettings(); window.scrollTo(0, 0); }
    } else if (page === "annual") {
      input.blur();
      showAnnual(annualYear()).then(() => window.scrollTo(0, 0));
    } else if (page === "room") {
      input.blur();
      const want = readCode(location.hash.slice(6));
      if (want && want !== room?.code && user && !roomBusy) joinRoom(want);
      else { drawRoom(); if (!room) loadLobbyCounts(); }
      window.scrollTo(0, 0);
    } else if (page === "edition") {
      input.blur();
      showEdition().then(() => window.scrollTo(0, 0));
    } else if (page === "quotes") {
      input.blur();
      renderQuotes(statsView, {
        mine: () => myQuotes, community: () => community.list, shared: () => shared, admin: () => admin, signedIn: () => !!user, cfg,
        favs: () => new Set(favKeys(favs)), onFav: (q) => { favs = setFav(favs, favKey(q), !isFav(pools(), q)); saveFavs(favs); scheduleSavedSync(); return isFav(pools(), q); },
        syncNote: () => (user ? (savedError ? `Not synced: ${savedError}` : "synced") : null),
        onSignIn: signIn,
        share: async (list) => { const r = (await cloud.submitQuotes(list)).results; refreshQueueCount(); return r; },
        withdraw: (id) => cloud.withdrawQuote(id),
        report: (id, reason) => cloud.reportQuote(id, reason),
        review: async (id, action, extra) => { const r = await cloud.reviewQuote(id, action, extra); refreshQueueCount(); return r; },
        queue: () => cloud.quoteQueue(),
        refresh: () => Promise.all([refreshQuotes(), syncSaved()]),
        onSave: (list) => setMine(list),
        onCfg: (ch) => { Object.assign(cfg, ch); saveSettings(cfg); },
        onType: (quote) => { location.hash = ""; newTest({ kind: "quote", quote }); },
        onTypeRandom: () => { location.hash = ""; newTest(quoteSource(test?.quote?.id)); },
        onBack: back
      });
      window.scrollTo(0, 0);
    } else if (page === "boards") {
      input.blur();
      renderBoards(statsView, { ...boardHandlers, onBack: back, onDaily: () => { location.hash = ""; newTest(dailySource()); }, onDailySurv: () => { location.hash = ""; newTest(dailySurvSource()); }, onSignIn: signIn });
      window.scrollTo(0, 0);
    } else if (page === "stats") {
      input.blur();
      renderStats(statsView, state, {
        ...boardHandlers,
        onBack: () => { location.hash = ""; },
        onDaily: () => { location.hash = ""; newTest(dailySource()); },
        onPractice: (words) => { location.hash = ""; newTest({ kind: "practice", words: shuffleSpread(words.flatMap((w) => [w, w, w]), mulberry32(randomSeed())), label: `Practice · ${words.length} trouble words ×3` }); },
        onDrill: () => { location.hash = ""; cfg.drill = "weak"; saveSettings(cfg); newTest({ kind: "drill" }); },
        onSlipDrill: (slip) => { location.hash = ""; cfg.drill = "slips"; saveSettings(cfg); newTest({ kind: "drill", drill: "slips", slip }); },
        onReset: async () => {
          if (user && cloud) await clearAccount({ store, cloud, uid: user.uid });
          else await store.clear();
          state = { ...emptyState(), profile: state.profile }; await store.set("profile", state.profile); updateStanding(); route();
        },
        account: { enabled: accountsEnabled, user, sync, syncError, name: boardName, country: myCountry },
        onCountry: async (cc) => {
          try { myCountry = await cloud.setCountry(cc); return cc ? "Saved. Your country shows on the boards from your next galley (and on the ones you're on, shortly)." : "Cleared."; }
          catch (e) { return `Couldn't save (${e?.code || "error"}).`; }
        },
        onRename: async (raw) => {
          const name = cleanName(raw);
          if (!name) return "Use 2 to 20 characters.";
          try { boardName = await cloud.setName(name); return "Saved."; }
          catch (e) { return e?.code === "functions/invalid-argument" ? e.message.replace(/^.*?: /, "") : `Couldn't save (${e?.code || "error"}).`; }
        },
        onSignIn: signIn, onSignOut: signOut
      });
      window.scrollTo(0, 0);
    } else if (test && !test.ended) { measure(); placeCaret(true); focusInput(); }
  }
  addEventListener("hashchange", route);
  // a real mouse movement (not a twitch) brings the top bar back
  addEventListener("pointermove", (e) => { if (document.body.classList.contains("quiet") && Math.abs(e.movementX) + Math.abs(e.movementY) > 4) document.body.classList.remove("quiet"); });
  if (import.meta.env.MODE === "uitest") window.__retype = { get state() { return state; }, get user() { return user; }, get test() { return test; } };

  applyDisplay();
  newTest({ kind: "normal" });
  // a first visit: the one idea that matters, before the first galley
  if (!state.totals.galleys && !seen("welcome")) {
    $("#during")?.insertAdjacentHTML("afterbegin", `<div class="welcome" id="welcome"><h2>Welcome to Corratype</h2>
      <ul><li><b>Accuracy counts double.</b> Your score is wpm × accuracy², so 80 wpm at 100% beats 100 wpm at 89%.</li>
      <li><b>Mistakes are marked like a proof</b>, and the words you fumble come back in practice until they don't.</li>
      <li><b>Perfect galleys drop pieces of type</b> for your collection, and <a href="#room">Race</a> puts you up against other typists.</li></ul>
      <button type="button" class="go" id="welcomeOk">Got it</button> <span class="sub">Just start typing: the text below is your first galley.</span></div>`);
    const done = () => { markSeen("welcome"); $("#welcome")?.remove(); };
    $("#welcomeOk")?.addEventListener("click", () => { done(); focusInput(); });
    welcomeOff = done;
  }
  route();
  whatsNew();
  checkEdition().catch(() => {});
}

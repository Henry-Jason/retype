// The coach: one line on the finish band now and then, pointing at the practice that fits what
// your recent galleys say, with a button to try it. Pure: it reads your history and suggests;
// the app decides how often to show it (not every galley) and does the clicking.

const avg = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const round10 = (x) => Math.min(140, Math.max(30, Math.round(x / 10) * 10)); // the target paces Settings offers

/** The galleys worth judging by: words, time, drills and quotes of 15 words or more, newest first. */
export const judged = (recent) => (recent || []).filter((r) => ["words", "time", "quote"].includes(r.mode) && (r.wordsDone || 0) >= 15).slice(0, 10);

/**
 * The note for now, or null. Each has an id (so the same one isn't repeated too soon), the text,
 * and an action: { label, set } to change settings, or { label, drill } to start a drill.
 * ctx: { recent, slips (slipProfile), last (this galley's analysis), rhythms (recent rhythm scores),
 *        cfg, weakCount, skip (ids shown lately) }
 */
export function coachNote({ recent, slips, last, rhythms = [], cfg, weakCount = 0, skip = [] }) {
  const g = judged(recent), notes = [];
  const acc = avg(g.map((r) => r.acc)), wpm = avg(g.map((r) => r.wpm));
  if (g.length >= 5 && acc < 94 && !cfg.gate) {
    notes.push({ id: "gate", text: `Accuracy's averaged ${acc.toFixed(1)}% over your last ${g.length} galleys, and it counts twice in the score. Try the accuracy gate: the galley stops if you drop below 95%.`, action: { label: "Gate at 95%", set: { gate: 95 } } });
  }
  if (slips && slips.total >= 10 && slips.worst && slips.counts[slips.worst] / slips.total >= 0.35) {
    const t = slips.worst, n = slips.counts[t];
    const names = { swap: "swapped letters", double: "doubled or undoubled letters", skip: "dropped letters", extra: "extra letters at the ends of words", near: "next-door keys", caps: "capitals" };
    notes.push({ id: "slip:" + t, text: `${n} of your last ${slips.total} slips were ${names[t]}. A slip drill goes after just those.`, action: { label: "Slip drill", drill: { drill: "slips", slip: t } } });
  }
  const h = last?.hesitation;
  if (h && h.count >= 3 && h.lost >= 2 && (cfg.lookahead ?? "all") === "all") {
    notes.push({ id: "ahead", text: `You stalled before ${h.count} words, about ${h.lost.toFixed(1)}s of this galley. That's reading, not fingers: fading the words more than three ahead trains your eyes to stay in front.`, action: { label: "Fade after 3", set: { lookahead: 3 } } });
  }
  const rh = rhythms.filter((x) => x != null).slice(0, 5);
  if (rh.length >= 3 && avg(rh) < 60 && !cfg.metronome) {
    notes.push({ id: "metronome", text: `Your rhythm's been around ${Math.round(avg(rh))} lately: bursts, then stalls. A metronome ticking once a word at ${round10(wpm || 40)} wpm helps even it out.`, action: { label: "Metronome on", set: { metronome: true, pace: round10(wpm || 40) } } });
  }
  if (g.length >= 8 && g.every((r) => r.acc >= 97)) {
    const p = round10(wpm * 1.1);
    if (!(cfg.ghost === "pacer" && cfg.pace >= p)) {
      notes.push({ id: "push", text: `Accuracy's been 97% or better for ${g.length} galleys running. Time to push the speed: race a pacer at ${p} wpm.`, action: { label: `Pacer at ${p}`, set: { ghost: "pacer", pace: p } } });
    }
  }
  if (weakCount >= 8) {
    notes.push({ id: "ladder", text: `${weakCount} words on your weak list. The clean ladder clears them: each one goes once you've typed it cleanly three times running.`, action: { label: "Clean ladder", drill: { drill: "ladder" } } });
  }
  return notes.find((n) => !skip.includes(n.id)) || null;
}

// What's new: one entry per release, newest first. The first entry's version is the app's version
// (package.json must match; a test checks). Each change is a short line a player would care about.
export const CHANGELOG = [
  {
    version: "0.9.0", date: "2026-12-05", title: "Marathons, and much longer galleys",
    changes: [
      "Marathon, under Words: a 5K, 10K, half or full marathon, measured in characters (a character is a metre, so the full one is 42,195). Kilometre markers in the text, a row on the till roll at each one, and splits with a fatigue chart at the end. Esc drops out.",
      "Custom word galleys now go up to 5,000 words (from 1,000), and flow runs to 8,000.",
      "Long galleys stay quick: only the stretch around the caret is laid out, so word 5,000 types like word 5.",
      "Galleys are stored more compactly, so long ones fit in your account."
    ]
  },
  {
    version: "0.8.6", date: "2026-12-02", title: "A round of visual fixes",
    changes: [
      "Fixed: chosen modifiers in the ✦ mods menu were underlined and squashed, borrowing the top bar's style.",
      "Fixed: from Duos, picking Words, Time or Survival left you in Duos.",
      "Fixed: the panel on the paper kept showing modifiers after you'd cleared them.",
      "Duos: the swap rule and how often are one choice, and the two names moved to the line above the paper, so the bar fits on one line.",
      "Smaller things: the till roll fades rows out at the top instead of cutting them in half, the room code box fits its hint, and the top bar's dropdowns are only as wide as what they show."
    ]
  },
  {
    version: "0.8.5", date: "2026-12-02", title: "Tidier bar and desk",
    changes: [
      "The top bar keeps ✦ mods on the same line: when the window's narrow it tightens its spacing, then shortens a few labels.",
      "Settings → Desk: fixed the tall empty rows, and each one now shows a sample (the pencil on a word, a bit of till roll, a stamp) in the colours you've picked."
    ]
  },
  {
    version: "0.8.4", date: "2026-12-02", title: "Mods menu fix",
    changes: ["Fixed: when the ✦ mods button wrapped onto a second line (60-second galleys, for one), its menu opened off the left edge of the window."]
  },
  {
    version: "0.8.3", date: "2026-12-02", title: "Your own target pace",
    changes: [
      "Target pace (for the pacer and the metronome) takes a number of your own, 10 to 300 wpm, in the box after the presets in Settings."
    ]
  },
  {
    version: "0.8.2", date: "2026-12-02", title: "No stray letters",
    changes: [
      "\"a\" and \"i\" no longer turn up in galleys unless punctuation is on, where they're proper words (\"I\", \"A\").",
      "That changes which words a seed deals, so challenge links made before today give different words, and today's daily changes once."
    ]
  },
  {
    version: "0.8.1", date: "2026-12-02", title: "A softer finish",
    changes: [
      "Rounder corners on cards, buttons and menus, and soft shadows in place of hard border lines.",
      "Smoother edges on the tilted stamp and clippings, and a screen-friendlier font for small numbers in tables and the till roll."
    ]
  },
  {
    version: "0.8.0", date: "2026-12-02", title: "More boards",
    changes: [
      "A board for each kind of galley: words (25, 50, 100) and time (15 to 120 seconds) on every word list, with or without punctuation, and survival by lives and floor. Your best goes on automatically, and the finish screen says where it put you.",
      "Duo boards: a pair's best online relay of each kind. Both of your copies are checked from the keystrokes and have to agree.",
      "Pick your country on the Stats page: a flag by your name, a filter on every board, and a Countries board adding up each country's top ten on PP."
    ]
  },
  {
    version: "0.7.0", date: "2026-12-02", title: "Modifiers and duos",
    changes: [
      "✦ mods, at the end of the top bar: stack rules on a galley. Lockout, No backspace, Ink limit, Proofread, Deadline, Blind, Fog, Hidden, Faded caret, Mirror, five ways to change the words, and Typewriter, Night shift and Deadline press.",
      "Lockout, No backspace, Ink limit and Deadline add PP, but only when your keystrokes show you kept to them. Mirror is unranked; a Lockout forfeit earns none.",
      "Named combos with their own seal: Hot Metal (No backspace, Blind, Lockout), Deadline Day, Graveyard Shift and Ghost Writer. Modifiers keep their own bests and go along in challenge links.",
      "Duos: two of you, one keyboard, one galley. Relay every few seconds or words, tag out when you slip, or split the keyboard down the middle. The finish shows a relay strip and who dropped it.",
      "Duos in friend rooms: the host picks a relay and everyone's paired up. Only the one whose turn it is can type, and you watch your partner's keys land on your galley. Sync races both of you side by side, scored as the worse half."
    ]
  },
  {
    version: "0.6.2", date: "2026-12-01", title: "Sprints you can see coming",
    changes: [
      "Sprints are now marked in the text: the tinted words are flat out, the plain ones easy, and each stretch is labelled where it starts.",
      "The paper warms during a sprint, and the readout by the pencil says which stretch you're in and how many words are left.",
      "In the easy stretches, a faint pacer runs at your usual speed. Choose 8, 12 or 20 words a stretch."
    ]
  },
  {
    version: "0.6.1", date: "2026-11-30", title: "Drills stick to real words",
    changes: [
      "Fixed: drills and the ladder picked up names and odd words from quotes. They now only use words from the word lists.",
      "Choose which list the ladder takes its words from: top 200, 1,000, 5,000 or all of them."
    ]
  },
  {
    version: "0.6.0", date: "2026-11-30", title: "Settings page",
    changes: [
      "Settings is a page of its own now, in sections, with a search bar (press / to search).",
      "A note like this one when there's something new, with the version number."
    ]
  },
  {
    version: "0.5.1", date: "2026-11-30", title: "Time and wpm where you can see them",
    changes: [
      "Live wpm in the stats above the paper.",
      "The time left (or how far through you are) and your wpm, written on the paper by the pencil. Stays visible in focus mode; the last 5 seconds turn red."
    ]
  },
  {
    version: "0.5.0", date: "2026-11-30", title: "Practice tools",
    changes: [
      "Slip-type drills, the clean ladder and sprint intervals, in the Drills tab.",
      "Pacer, metronome, look-ahead fade and the accuracy gate, in Settings.",
      "Rhythm, slip types and hesitations on the results; a coach with suggestions now and then.",
      "Fixed: drills weren't saving to your account."
    ]
  },
  {
    version: "0.4.0", date: "2026-11-30", title: "Drills",
    changes: [
      "Drills mode: your slow and mistyped words, turning up more often.",
      "Picking a mode on the Stats, Quotes or Boards page takes you straight back to typing."
    ]
  }
];
export const VERSION = CHANGELOG[0].version;

const cmp = (a, b) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
/** Releases newer than the version you last saw, newest first (just the latest if you've never seen one). */
export function unseen(last) {
  if (!last) return CHANGELOG.slice(0, 1);
  return CHANGELOG.filter((e) => cmp(e.version, last) > 0);
}

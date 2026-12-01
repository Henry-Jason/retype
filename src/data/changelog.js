// What's new: one entry per release, newest first. The first entry's version is the app's version
// (package.json must match; a test checks). Each change is a short line a player would care about.
export const CHANGELOG = [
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

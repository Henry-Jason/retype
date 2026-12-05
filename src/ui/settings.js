// Settings: defaults, the settings page's options (in sections), and saving to this browser.
export const DEFAULTS = {
  mode: "words", words: 25, time: 30, marathon: "5k",
  layout: "galley", lines: 3, size: "m", font: "courier", slide: "smooth", theme: "system",
  stop: "off", backspace: "on", sudden: false, ratio: 0.4, drillFocus: "both", drillLen: 50, drill: "weak", drillSlip: "auto", ladderSize: 10, ladderList: "10k", sprintRounds: 3, sprintLen: 12, sprintPacer: true,
  pace: 60, paperStats: "both", metronome: false, gate: 0, lookahead: "all",
  list: "200", punct: false, nums: false,
  focus: false, live: true, paceLine: true, margin: true, roll: true, sound: "off", errSound: false, bell: true,
  indent: "auto", ghost: "best", lendGhosts: true, quietTop: true,
  survLives: 3, survRegen: false, survFloor: 30,
  pencil: "red", paper: "thermal", ink: "pencil",
  quoteFrom: "all", quoteLen: "any", quoteSource: null, quoteClean: false, quoteFavs: false,
  mods: [], deadlinePace: 40,
  duoNames: ["Player 1", "Player 2"], duoRule: "time", duoTurn: 10, duoMode: "time", duoLength: 60, duoClean: false
};

export const PRESETS = { words: [25, 50, 100], time: [15, 30, 60, 120], drill: [25, 50, 100] };
export const LIMITS = { words: [1, 5000], time: [5, 600] };
export const SLIDE = { off: 0, fast: 70, smooth: 110, slow: 160 };
export const FS = { galley: { s: 34, m: 42, l: 50 }, page: { s: 24, m: 30, l: 36 } };
export const FONTS = {
  courier: '"Courier Prime","Courier New",ui-monospace,monospace',
  plex: '"IBM Plex Mono",ui-monospace,monospace',
  atkinson: '"Atkinson Hyperlegible Mono",ui-monospace,monospace'
};

export const SETTINGS = [
  { section: "Layout", blurb: "How the text sits on the page and how it looks." },
  { key: "layout", label: "Text layout", help: "A single line that slides past a fixed pencil, or a page of several lines where the pencil moves.", options: [["galley", "Galley strip"], ["page", "Page"]], restart: true },
  { key: "lines", label: "Lines on the page", options: [[2, "2"], [3, "3"], [4, "4"], [5, "5"]], when: (c) => c.layout === "page", restart: true },
  { key: "size", label: "Text size", options: [["s", "Small"], ["m", "Medium"], ["l", "Large"]], restart: true },
  { key: "font", label: "Typeface", options: [["courier", "Courier Prime"], ["plex", "IBM Plex Mono"], ["atkinson", "Atkinson Mono"]], restart: true },
  { key: "slide", label: "Slide speed", help: "How quickly the text (or the pencil, on a page) moves to the next letter.", options: [["off", "Off"], ["fast", "Fast"], ["smooth", "Smooth"], ["slow", "Slow"]] },
  { key: "theme", label: "Theme", options: [["system", "System"], ["light", "Light"], ["dark", "Dark"]] },
  { section: "While typing", blurb: "What's on screen while you type, and what fades away." },
  { key: "quietTop", label: "Fade the top bar while typing", help: "The modes, options and buttons above the paper fade once you start typing, and come back when you move the mouse or finish.", options: [[true, "On"], [false, "Off"]] },
  { key: "focus", label: "Focus mode", help: "Fade everything except the text while you type, the stats and corrections too.", options: [[false, "Off"], [true, "On"]] },
  { key: "live", label: "Live stats", help: "WPM, accuracy, clean streak and progress above the paper.", options: [[true, "Show"], [false, "Hide"]] },
  { key: "paperStats", label: "On the paper", help: "The time left (or how far through you are) and your live wpm, written on the paper just above the text, where you're already looking. Stays visible in focus mode.", options: [["both", "Time and wpm"], ["clock", "Time only"], ["off", "Off"]] },
  { key: "paceLine", label: "Progress line", help: "A thin line along the paper: time left in a timed galley, how far through a word galley, or how close you are to your best survival run. It turns green when you're on course to beat your best and red when you're behind it.", options: [[true, "Show"], [false, "Hide"]] },
  { key: "margin", label: "Corrections margin", options: [[true, "Show"], [false, "Hide"]] },
  { key: "roll", label: "Till roll while typing", help: "The receipt still prints at the end.", options: [[true, "Show"], [false, "Hide"]] },
  { key: "lookahead", label: "Look-ahead", help: "Fade the words more than this far ahead of the one you're on. Fewer words in view trains your eyes to read just in front of your fingers, instead of stalling before each word.", options: [["all", "All"], [3, "3 words"], [2, "2 words"], [1, "1 word"]] },
  { section: "Accuracy", blurb: "How strict a galley is about mistakes." },
  { key: "stop", label: "Stop on error", help: "Letter: you can't move on until you press the right key. Word: space won't work until the word is right.", options: [["off", "Off"], ["letter", "Letter"], ["word", "Word"]] },
  { key: "backspace", label: "Backspace", help: "Limit corrections to train getting it right first time.", options: [["on", "Anywhere"], ["word", "This word only"], ["off", "Off"]] },
  { key: "sudden", label: "Sudden death", help: "One mistake ends the galley. Sudden-death galleys keep their own bests and don't count towards rank.", options: [[false, "Off"], [true, "On"]], restart: true },
  { key: "gate", label: "Accuracy gate", help: "Drop below this accuracy and the galley stops, so you go again. Checked at the end of each word once you've typed 50 keys. Not in races, survival or the daily galleys.", options: [[0, "Off"], [95, "95%"], [97, "97%"], [99, "99%"]], restart: true },
  { section: "Modifiers", blurb: "Optional rules to stack on a galley. Pick them from ✦ mods at the end of the top bar." },
  { key: "deadlinePace", label: "Deadline pace", help: "Under the Deadline modifier, each word's window: its letters and a space at this speed, and never less than 0.8 seconds.", options: [[30, "30"], [40, "40"], [50, "50"], [60, "60"], [80, "80"]], restart: true },
  { section: "Practice", blurb: "Ghosts, the pacer, the metronome and drills." },
  { key: "ghost", label: "Ghost", help: "Your best: a faint second caret replaying your best run of the same kind (same length and word list, script or quote length). Pacer: a caret moving steadily at your target pace, to chase or to sit just behind. Racing a run from its results always brings its ghost.", options: [["best", "Your best"], ["pacer", "Pacer"], ["off", "Off"]], restart: true },
  { key: "pace", label: "Target pace", help: "For the pacer and the metronome, in words a minute. Type your own (10 to 300) in the box at the end.", options: [[30, "30"], [40, "40"], [50, "50"], [60, "60"], [70, "70"], [80, "80"], [90, "90"], [100, "100"], [120, "120"], [140, "140"]], custom: [10, 300], when: (c) => c.ghost === "pacer" || c.metronome, restart: true },
  { key: "metronome", label: "Metronome", help: "A soft tick once a word at your target pace, to type to. Helps even out bursts and stalls.", options: [[false, "Off"], [true, "On"]] },
  { key: "ratio", label: "Drill: weak word share", help: "How much of a drill galley is your slow and mistyped words; the rest is ordinary words from your word list. Normal galleys never have them.", options: [[0.25, "25%"], [0.4, "40%"], [0.6, "60%"]] },
  { section: "Words", blurb: "What ordinary galleys are made of." },
  { key: "list", label: "Word list", help: "The most common English words, from the top 200 up to the top 10,000.", options: [["200", "Top 200"], ["1k", "Top 1,000"], ["5k", "Top 5,000"], ["10k", "Top 10,000"]], restart: true },
  { key: "punct", label: "Punctuation", help: "Capitals, commas, full stops and question marks.", options: [[false, "Off"], [true, "On"]], restart: true },
  { key: "nums", label: "Numbers", options: [[false, "Off"], [true, "On"]], restart: true },
  { section: "Survival", blurb: "Endless typing until your lives run out." },
  { key: "survLives", label: "Lives", help: "A word costs a life at its first wrong key, even if you fix it; more mistakes in the same word are free. Each number of lives keeps its own best.", options: [[1, "1"], [3, "3"], [5, "5"], [10, "10"]], restart: true, surv: true },
  { key: "survFloor", label: "Speed floor", help: "If your last 10 words drop below this speed, you lose a life. Stops a run being won by crawling.", options: [[0, "Off"], [20, "20"], [30, "30"], [40, "40"], [60, "60"]], restart: true, surv: true },
  { key: "survRegen", label: "Regain lives", help: "Win a life back after 50 clean words in a row, up to what you started with. Kept apart from runs without it.", options: [[false, "Off"], [true, "On"]], restart: true, surv: true },
  { section: "Sound", blurb: "Keys, slips and milestones." },
  { key: "sound", label: "Key sound", options: [["off", "Off"], ["click", "Click"], ["type", "Typewriter"]] },
  { key: "errSound", label: "Error sound", options: [[false, "Off"], [true, "On"]] },
  { key: "bell", label: "Milestone bell", help: "A typewriter bell for clean streaks of 25, 50 and 100, a new survival region and passing your best, and a thump when the stamp lands.", options: [[true, "On"], [false, "Off"]] },
  { section: "Quotes", blurb: "Which quotes come up in quote mode." },
  { key: "quoteFavs", label: "Which quotes", help: "Only the quotes you've hearted, or all of them. Heart a quote while typing it, on the results, or on the Quotes page.", options: [[false, "All"], [true, "Favourites"]], quote: true },
  { key: "quoteLen", label: "Quote length", help: "Short is up to 20 words, medium 21 to 45, long anything over.", options: [["any", "Any"], ["short", "Short"], ["medium", "Medium"], ["long", "Long"]], quote: true },
  { key: "quoteFrom", label: "Quotes from", help: "The built-in library, quotes other players shared, the ones you've added, or all of them. Add and share your own on the Quotes page.", options: [["all", "Everything"], ["library", "Library"], ["community", "Everyone's"], ["mine", "Yours"]], quote: true },
  { key: "quoteClean", label: "Strong language in quotes", help: "Shared quotes with swearing are marked when they're reviewed. Hide them if you'd rather not type them.", options: [[false, "Allow"], [true, "Hide"]], quote: true },
  { section: "Code", blurb: "Typing scripts." },
  { key: "indent", label: "Indentation", help: "Auto: indentation fills in, and space or Enter at the end of a line moves you to the next one. Manual: type the indentation yourself and press Enter to end each line.", options: [["auto", "Auto"], ["manual", "Manual"]], restart: true },
  { section: "Online", blurb: "What you share when you're signed in." },
  { key: "lendGhosts", label: "Lend your runs as ghosts", help: "When you're signed in, your latest 25-word, 30-second, short-quote and survival runs can be raced as ghosts in quick races by players who'd otherwise be alone, with your board name on them. Only galleys finished while this is on are lent.", options: [[true, "Yes"], [false, "No"]] }
];

const KEY = "retype-settings-v1";
export function loadSettings() {
  const cfg = { ...DEFAULTS };
  try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY)) || {}); } catch { /* private window: defaults */ }
  return cfg;
}
export function saveSettings(cfg) {
  try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* nothing to do */ }
}

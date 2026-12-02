// Writes database.rules.json (the Realtime Database rules for friend rooms). The rules language
// has no functions, so the repeated checks are spelled out here once and pasted in.
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const room = "data.parent()"; // from any direct child of rooms/$code
const isHost = `(${room}.child('host').val() === auth.uid || (!${room}.exists() && newData.parent().child('host').val() === auth.uid))`;
const hostOnly = { ".write": `auth != null && ${isHost}` };

const rules = {
  rules: {
    ".read": false,
    ".write": false,
    rooms: {
      ".indexOn": ["created"],
      $code: {
        ".read": "auth != null",
        // the host can take the whole room down; nothing else is written at this level
        ".write": "auth != null && data.child('host').val() === auth.uid && !newData.exists()",
        ".validate": "$code.matches(/^[A-HJKMNP-Z2-9]{5}$/) && newData.hasChildren(['host', 'created', 'settings', 'round', 'state'])",
        host: {
          ".write": "auth != null && (" + [
            // making the room
            `(!${room}.exists() && newData.val() === auth.uid)`,
            // the host handing it to another player
            `(data.val() === auth.uid && ${room}.child('players').child(newData.val()).exists())`,
            // a player taking over from a host who has gone
            `(newData.val() === auth.uid && ${room}.child('players').child(auth.uid).exists() && ${room}.child('players').child(data.val()).child('online').val() !== true)`
          ].join(" || ") + ")",
          ".validate": "newData.isString()"
        },
        created: { ".write": `auth != null && !data.exists() && ${isHost}`, ".validate": "newData.val() === now" },
        settings: {
          ...hostOnly,
          ".validate": "newData.hasChildren(['mode', 'length', 'list', 'punct', 'nums'])",
          mode: { ".validate": "newData.val() === 'words' || newData.val() === 'time' || newData.val() === 'quote' || newData.val() === 'survival'" },
          length: { ".validate": "newData.isNumber() && newData.val() >= 5 && newData.val() <= 1000" },
          quoteLen: { ".validate": "newData.val() === 'any' || newData.val() === 'short' || newData.val() === 'medium' || newData.val() === 'long'" },
          lives: { ".validate": "newData.isNumber() && newData.val() >= 1 && newData.val() <= 10" },
          floor: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 60" },
          list: { ".validate": "newData.val() === '200' || newData.val() === '1k' || newData.val() === '5k' || newData.val() === '10k'" },
          punct: { ".validate": "newData.isBoolean()" },
          nums: { ".validate": "newData.isBoolean()" },
          // duos (core/relay.js): teams of two share a galley
          relay: { ".validate": "newData.val() === 'off' || newData.val() === 'time' || newData.val() === 'words' || newData.val() === 'tag' || newData.val() === 'sync'" },
          turn: { ".validate": "newData.val() === 5 || newData.val() === 10 || newData.val() === 15" },
          $other: { ".validate": false }
        },
        // duos: who's paired with whom for each round, set by the host when it starts
        teams: {
          ...hostOnly,
          $round: {
            $tid: {
              ".validate": "$tid.matches(/^t[0-9]$/)",
              $seat: { ".validate": "($seat === '0' || $seat === '1') && newData.isString() && newData.val().length <= 128" }
            }
          }
        },
        round: { ...hostOnly, ".validate": "newData.isNumber() && newData.val() >= 0 && (!data.exists() || newData.val() >= data.val())" },
        seed: { ...hostOnly, ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 4294967295" },
        startAt: { ...hostOnly, ".validate": "newData.isNumber() && newData.val() <= now + 60000" },
        state: { ...hostOnly, ".validate": "newData.val() === 'lobby' || newData.val() === 'race' || newData.val() === 'done'" },
        // public rooms are listed for quick races; that's decided when the room is made
        public: { ".write": `auth != null && !data.exists() && ${isHost}`, ".validate": "newData.isBoolean()" },
        // public rooms: when the next race starts on its own
        autoAt: { ...hostOnly, ".validate": "newData.isNumber() && newData.val() <= now + 120000" },
        // quick races with nobody else around: ghosts every browser replays (see core/racers.js)
        ghosts: {
          ...hostOnly,
          $gid: {
            ".validate": "$gid.matches(/^g[0-9]$/) && newData.hasChildren(['name', 'wpm', 'acc'])",
            name: { ".validate": "newData.isString() && newData.val().length <= 40" },
            wpm: { ".validate": "newData.isNumber() && newData.val() > 0 && newData.val() <= 400" },
            acc: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 100" },
            words: { ".validate": "newData.isNumber() && newData.val() >= 0" },
            secs: { ".validate": "newData.isNumber() && newData.val() >= 0" },
            pace: { ".validate": "newData.isBoolean()" },
            keys: { ".validate": "newData.isString() && newData.val().length <= 200000" },
            targets: { $i: { ".validate": "newData.isString() && newData.val().length <= 200" } },
            $other: { ".validate": false }
          }
        },
        // a quote race: the quote, picked by the host's browser and typed by everyone
        quote: {
          ...hostOnly,
          ".validate": "newData.hasChildren(['id', 'text'])",
          id: { ".validate": "newData.isString() && newData.val().length <= 100" },
          text: { ".validate": "newData.isString() && newData.val().length >= 2 && newData.val().length <= 2000" },
          by: { ".validate": "newData.isString() && newData.val().length <= 80" },
          source: { ".validate": "newData.isString() && newData.val().length <= 80" },
          $other: { ".validate": false }
        },
        entrants: { ...hostOnly, $uid: { ".validate": "newData.val() === true" } },
        players: {
          $uid: {
            // you can only put yourself in a room that exists (or that you're making)
            ".write": `auth != null && auth.uid === $uid && (data.parent().parent().exists() || newData.parent().parent().child('host').val() === auth.uid)`,
            ".validate": "newData.hasChildren(['name', 'joined', 'online'])",
            name: { ".validate": "newData.isString() && newData.val().length >= 1 && newData.val().length <= 24" },
            joined: { ".validate": "newData.isNumber() && newData.val() <= now" },
            online: { ".validate": "newData.isBoolean()" },
            $other: { ".validate": false }
          }
        },
        runs: {
          $round: {
            $uid: {
              // your own run, in the current round, once you're in the room
              ".write": "auth != null && auth.uid === $uid && root.child('rooms').child($code).child('players').child($uid).exists() && root.child('rooms').child($code).child('round').val() + '' === $round",
              ".validate": "newData.hasChildren(['c', 'w', 'wpm', 'acc', 'done', 'at'])",
              c: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() < 100000" },
              w: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 5000" },
              wpm: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() < 1000" },
              acc: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 100" },
              done: { ".validate": "newData.isBoolean()" },
              secs: { ".validate": "newData.isNumber() && newData.val() >= 0" },
              score: { ".validate": "newData.isNumber() && newData.val() >= 0" },
              l: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 10" },
              at: { ".validate": "newData.isNumber()" },
              $other: { ".validate": false }
            }
          }
        },
        $other: { ".validate": false }
      }
    },
    // duos: each team's keystrokes, batch by batch, written only by that team's two players, in
    // the current round, each as their own seat. Never edited once written. Kept out of rooms/ so
    // watching a room doesn't carry every keystroke. Turn-taking itself is kept by the browsers.
    relays: {
      $code: {
        ".read": "auth != null",
        $round: {
          $tid: {
            $batch: {
              ".write": "auth != null && !data.exists() && root.child('rooms').child($code).child('round').val() + '' === $round && (root.child('rooms').child($code).child('teams').child($round).child($tid).child('0').val() === auth.uid || root.child('rooms').child($code).child('teams').child($round).child($tid).child('1').val() === auth.uid)",
              ".validate": "newData.hasChildren(['s', 'n', 'k']) && root.child('rooms').child($code).child('teams').child($round).child($tid).child(newData.child('s').val() + '').val() === auth.uid",
              s: { ".validate": "newData.val() === 0 || newData.val() === 1" },
              n: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() < 100000" },
              k: { ".validate": "newData.isString() && newData.val().length <= 20000" },
              end: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() < 10000" },
              $other: { ".validate": false }
            }
          }
        }
      }
    },
    // public rooms open for quick races, one entry each, written only by that room's host
    lobby: {
      ".read": "auth != null",
      ".indexOn": ["at"],
      $code: {
        ".write": "auth != null && (root.child('rooms').child($code).child('host').val() === auth.uid || newData.parent().parent().child('rooms').child($code).child('host').val() === auth.uid)",
        ".validate": "newData.hasChildren(['mode', 'n', 'state', 'at'])",
        mode: { ".validate": "newData.val() === 'words' || newData.val() === 'time' || newData.val() === 'quote' || newData.val() === 'survival'" },
        n: { ".validate": "newData.isNumber() && newData.val() >= 0 && newData.val() <= 50" },
        state: { ".validate": "newData.val() === 'lobby' || newData.val() === 'race' || newData.val() === 'done'" },
        at: { ".validate": "newData.val() === now" },
        $other: { ".validate": false }
      }
    }
  }
};

const out = fileURLToPath(new URL("../database.rules.json", import.meta.url));
writeFileSync(out, JSON.stringify(rules, null, 2) + "\n");
console.log("Wrote database.rules.json");

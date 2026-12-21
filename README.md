# PokéParty

A real-time, head-to-head Pokémon trivia party game. Everyone joins a room, a prompt appears
("Name a Pokémon with the ability Levitate"), and players take turns naming answers before the
clock runs out. No repeats. Time out and you lose a heart; the last trainer standing wins.
Rarer answers score more points.

Fan-made and **non-commercial**. Not affiliated with Nintendo, Game Freak, Creatures, or The
Pokémon Company. Inspired by party word games like krillion.io's *Puffer Party* and by
[Pokédle](https://pokedle.net) (inspiration only, no data or assets taken from it).

## Quick start

Requires Node 20.9+.

```bash
npm install
npm run build:data   # optional: /data is checked in; re-run to refresh from PokéAPI + Bulbapedia
npm run dev          # Next.js on :3000 + socket server on :3001
```

Open http://localhost:3000, create a room, and open the invite link in a second tab (each tab is
its own player) or on your phone.

**Playing on phones over LAN:** run `npm run dev`, then browse to `http://<your-LAN-IP>:3000`.
The client connects to the socket server on the same host at port 3001, and
`next.config.ts` already allows common private-network origins in dev.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Next dev server and socket server (watch mode) side by side |
| `npm run build:data` | Rebuild `/data/*.json` from PokéAPI, then `/data/lore/*.json` from Bulbapedia |
| `npm test` | Vitest: matcher, prompt generation, and room state machine |
| `npm run prompts:report` | Every template's success rate and answer counts under several gen filters |
| `npm run prompts:report -- --judge "Name a Fire-type Pokémon" charzard vulpix` | Try inputs against a prompt |
| `npm run typecheck` / `npm run lint` | `tsc --noEmit` / ESLint |
| `npm run build` / `npm start` | Production Next.js build / serve |
| `npm run start:server` | Production socket server |

## How it works

```
scripts/        build-time data pulls (cached in .cache/, throttled)
data/           generated JSON the game reads at runtime
src/engine/     question engine: dataset, matcher, rarity, prompt templates (no I/O, no sockets)
src/shared/     protocol types + settings shared by server and client
server/         Socket.IO server: room manager + authoritative room state machine
src/app, src/components, src/lib   Next.js frontend
tests/          unit tests
```

### Data

- `scripts/build-data.ts` pulls Pokémon, forms, stats, types, abilities, moves, evolutions, items,
  and generations from the [PokéAPI](https://pokeapi.co) GraphQL endpoint in a few dozen paged
  queries. Responses are cached under `.cache/` and requests are throttled and retried with
  backoff, in line with PokéAPI's fair-use policy. Delete `.cache/` to force a fresh pull.
- `scripts/build-lore.ts` reads category listings from the
  [Bulbapedia](https://bulbapedia.bulbagarden.net) MediaWiki API (about 1 request per second, cached)
  and merges them with a hand-curated main-series layer (`scripts/lore-curation.ts`): professors,
  Gym Leaders, Elite Four, Champions, villain teams and leaders, Frontier Brains, towns, regions,
  and Pokémon groups (legendary, mythical, Ultra Beasts, paradox, fossils, starters, babies).

### Question engine

Each prompt is a `PromptTemplate` (`src/engine/prompts/templates.ts` and `templates-extra.ts`) with `text`,
`generateParams`, `validAnswers`, `minAnswers`, and a `difficulty` (`easy` / `party` / `hard`). There are
115 templates across 11 categories: base stats, types, abilities, moves, evolution, generations and names,
legendaries and groups, Pokédex trivia, characters, items, and places. The generator picks a category,
then a template that fits the room's difficulty, and rerolls when a combination has too few answers under
the room's generation filter. Easy is famous Pokémon, types, starters and Gym Leaders; Party (the default)
adds middle-difficulty questions; Pokédex Complete unlocks Smogon-style trivia (stat thresholds, priority,
catch rate, letter-of-the-alphabet abilities, and the rest of the deep cuts).

Answer matching (`src/engine/matcher.ts`):

- Input is normalized: case, accents, punctuation, and "♀/♂" are folded, so `mr mime`, `Mr. Mime`,
  and `MR.MIME` all match, and so do `farfetchd` and `flabebe`.
- An exact name or alias always wins. Otherwise a typo budget scaled to input length allows
  `charzard` → Charizard but never turns an exact wrong answer (Raichu on a Fire prompt) into a
  right one.
- Regional forms: "Alolan Vulpix", "Vulpix Alola", and so on all resolve. A form only counts as its
  own answer when its base species doesn't qualify; on an Ice prompt, plain "Vulpix" is credited
  as Alolan Vulpix.
- Characters who appear in several lists (Lance, Koga, Kukui) are one answer.

Rarity scoring (`src/engine/rarity.ts`) ranks each answer among the prompt's valid answers. It
blends a fame prior (starters, legendaries, and early generations are "famous") with how often
players have actually given that answer. Answers score 100–300 points across four tiers
(common, uncommon, rare, ultra). An ultra-rare stamps **ULTRA** across the arena with a short
sting — bigger than the rare chime.

### Multiplayer

The socket server (`server/`) is authoritative: it owns the timer, turn order, validation, lives,
and scoring. Clients only ever receive the prompt text, the answer count, and the answers already
claimed, never the answer list.

- **Rooms:** 4-letter codes, 2–8 players. Guests tap **I'm ready** so the lobby shows checkmarks; bots and the host
  start ready. The host's **Start game** lights up when everyone seated is ready, or they can **Start anyway**
  (force-start) once at least two trainers are in (a test bot counts). The first prompt stays up for 10 seconds so
  everyone can read it, then turns begin. The host picks a night in one tap (**Kanto Night**, **Kids**,
  **Competitive**, **Lore only**, or **Everything**); **Customize** still has Easy / Party / Pokédex Complete,
  generations as **1–9 chips** (plus **Kanto only** / **All gens**), and the raw category toggles. Timer (default 10s, the same all game) and lives (default 3) stay on
  the main card. Fresh rooms default to Party across gens 1–9 until the host chips a preset.
- **Turns:** a valid answer goes on the wall with its sprite and points. "Already said!" and
  wrong answers let you keep typing until the clock runs out. A timeout costs a heart.
- **Type ahead:** your box stays active on other players' turns, so you can have an answer ready.
  Press Enter early to queue it; it sends the instant your turn starts. Nothing is sent (or shown
  to others) before your turn, and a new prompt clears whatever you'd typed.
- **A miss gives everyone else one more go:** a prompt stays up as long as players keep answering. When
  someone runs out of time they lose a heart, the prompt stays in play, and every other player gets one
  more turn on it. The player who missed never has to face it again. Once everyone else has had their
  turn, the prompt moves on: the room is shown a few answers that were still up for grabs and the next
  player starts a fresh one (like Puffer Party). If a second player misses during that go round, it
  moves on immediately (`MISSES_PER_PROMPT` in `src/shared/protocol.ts`). Answers are never revealed
  while a prompt is still live.
- **Clearing a prompt:** a prompt is cleared once every active player has given enough correct answers,
  or once about **60%** of the pool is on the wall (`POOL_CLEAR_RATIO`). The per-player target scales with
  pool size and who's still playing (capped at `ANSWERS_PER_PLAYER`, currently 4): a 12-answer prompt in a
  six-player lobby only needs one each. The prompt card shows `12 answers` vs `~80 answers` so a tiny pool
  is a warning to skip and a huge one is permission to guess Pikachu. Pedestal pips match the target.
  Players who are eliminated or
  disconnected aren't counted. If a prompt's whole answer pool is claimed first, it clears early.
- **Skipping:** when a prompt first appears, whoever's turn it is can **Skip** it. That passes the
  prompt to the next player (no heart lost), who can skip too, and so on.
  Once every active player has skipped, a fresh prompt replaces it. The moment anyone answers it
  correctly, the prompt is in play and can't be skipped any more. Running out of time instead of
  skipping still costs a heart. The test bot **Picky** skips every fresh prompt, so you can try this
  without friends.
- **Jirachi's blessing:** every player has a golden bar under their name that fills with the points
  each correct answer scores, so rare answers fill it fastest. When it reaches `BLESSING_THRESHOLD`
  (3500, about twenty answers) Jirachi flies in and grants an extra life, up to `MAX_BONUS_LIVES`
  (2) above your starting hearts; the surplus carries over. At the cap the bar stays full and pays out
  as soon as you lose a life. Both numbers live in `src/shared/protocol.ts`; the logic is `Room.bless`.
- **Sound:** beeps are still synthesized. The bed is HITO’s [Night lofi playlist](https://www.youtube.com/watch?v=cIZhlFIyJ_Y)
  through the official YouTube player (visible mini embed, looping). If YouTube is blocked, it
  falls back to royalty-free lofi in `public/music/` (TAD and omfgdude on OpenGameArt — CC0 / CC-BY 4.0).
  Mute and volume sit in the corner. The last three seconds of a turn duck the mix for a tense
  heartbeat. `prefers-reduced-motion` silences the bed; SFX still follow mute and volume. Browsers
  start music after the first tap.
- **The arena:** the whole screen is the ruin cave. Each player stands as a distinct Pokémon on a
  pedestal around a Gyarados (you're always at the bottom), with the prompt, answer box and answer wall floating over
  it. Seats are auto-assigned a unique mascot on join; anyone can swap in the lobby while that pick
  is free. The geometry is measured from the viewport, so it scales from phones to big monitors. It locks onto whoever's turn it is, charging up as their timer drains, and when time runs
  out it fires **Hyper Beam** at them, which is the heart they lose. It's all client-side visuals
  driven by the server's turn timer and `timeout` event (`src/components/arena/`); sprites are the
  animated Gen 5 GIFs from the PokéAPI sprites repo.
- **Game over:** shows the winner, standings, rarest answer, and some answers nobody said.
  Only the host can **Play again** (back to the same lobby). Guests and spectators tap **Ask for
  rematch** so the host sees the nudge instead of a silent spinner. Anyone who joined late as a
  spectator sits automatically if a seat is free.
- **Disconnects:** a disconnected player's turns are skipped. Reloading or reconnecting reclaims
  the seat (per-tab token), and so does rejoining with the same nickname within 60 seconds. The
  host role passes on if the host leaves.
- **Late join:** arriving after Start no longer bounces you. You watch the arena (no answers, no
  turns) and keep the same id; Play again promotes you into the lobby as a regular trainer.

### Daily pack

A solo run of **seven Party prompts**, 25 seconds each (same as Krillion's Daily Dive), seeded from
the UTC date so everyone gets the same pack. One answer each (or skip / time out). Rarity scoring is
the same engine, but it does not use live usage
stats, so a given answer is worth the same points for everyone. The Next.js API (`/api/daily`)
judges guesses; answer keys never leave the server. Progress and the home-screen streak live in
`localStorage`. Finish the pack to keep the streak; miss a UTC day and it resets.

### Test bots

The host can add bots in the lobby (the **Add a test bot** panel), so you can try the game solo or
fill a room without recruiting friends. Bots run on the server and go through the same
`Room.submit()` path as people, so they exercise the real timer, validation, hearts, and scoring.

| Bot | Behavior |
| --- | --- |
| ⚡ Whiz | Fast and always right |
| 🙂 Casual | Mostly right; sometimes typos, a wrong guess first, or gives up |
| 🤪 Clumsy | Every turn: a wrong answer, a duplicate, then a typo'd correct answer |
| 😴 Sleepy | Never answers: tests timeouts, heart loss, and elimination |

Bots only join in the lobby, count toward the 8-player cap, never become host, and don't keep a
room alive: if the last human leaves, the game pauses (and the room is eventually swept). Their
logic lives in `server/bots.ts` as a pure `planTurn()` function, covered by `tests/bots.test.ts`.

Room state lives in memory. The only thing written to disk is the answer-usage history used for
rarity (`server-data/usage.json`).

## Configuration

| Variable | Used by | Default |
| --- | --- | --- |
| `NEXT_PUBLIC_SOCKET_URL` | frontend (build time) | `<page protocol>//<page host>:3001` |
| `PORT` | socket server | `3001` |
| `CLIENT_ORIGIN` | socket server CORS, comma-separated | any origin |
| `USAGE_FILE` | socket server | `server-data/usage.json` |
| `POKEPARTY_DATA_DIR` | engine | `./data` |

## Deploying

The frontend and the socket server deploy separately.

1. **Socket server** on Railway, Fly.io, Render, or any long-running Node host (not serverless,
   because it holds WebSockets and in-memory rooms):
   - Install: `npm install`
   - Start: `npm run start:server`
   - Set `CLIENT_ORIGIN=https://your-frontend.vercel.app`. The host's `PORT` is picked up
     automatically.
   - Optional: mount a volume and point `USAGE_FILE` at it so rarity history survives restarts.
   - Run a single instance. Rooms are in memory, so scaling out would need sticky sessions and a
     shared store.
   - Health check: `GET /health`.
2. **Frontend** on Vercel: import the repo, set `NEXT_PUBLIC_SOCKET_URL=https://your-socket-host`,
   and deploy.

PartyKit or Cloudflare Durable Objects would also fit well, since one room maps naturally to one
durable object. That route means porting `server/room.ts` behind their connection API. The room
logic itself has no Socket.IO dependency; it talks through the small `RoomIO` interface.

## Attribution and license notes

- Pokémon data and sprites: [PokéAPI](https://pokeapi.co) and
  [PokeAPI/sprites](https://github.com/PokeAPI/sprites). Data is pulled at build time only and
  cached, following PokéAPI's fair-use policy.
- Character, location, and group data: [Bulbapedia](https://bulbapedia.bulbagarden.net), licensed
  [CC BY-NC-SA 2.5](https://creativecommons.org/licenses/by-nc-sa/2.5/). Derived data in
  `data/lore/` carries the same license. Because of this, the project must stay non-commercial,
  and the attribution footer must remain in the app.
- Pokémon and all related names are trademarks of Nintendo, Game Freak, Creatures Inc., and The
  Pokémon Company. This fan project uses original styling and no official logos.

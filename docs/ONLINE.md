# Online play, the website and sync

The Beat the Clock Trivia website (`web/`) is a small Node server hosted on Render. It does three things:

1. **Serves the website**: a phone-friendly version of the game (`web/public/`, plain HTML, CSS and JavaScript, no build step) with the same four themes as the app.
2. **Runs online rooms**: the server is the referee, using a JavaScript copy of the app's rules (`web/lib/engine.js`, a port of `MatchEngine.swift`). Players on the website and in the app join the same room with the same 5-letter code.
3. **Syncs players**: name, badge and stats follow you between the app and the website, linked with a one-time code. No accounts or email.

Nearby play in the app (Multipeer Connectivity) is unchanged and needs no internet.

## Hosting on Render

1. Render → **New → Blueprint**, pick this repository. `render.yaml` creates the web service `trivia-clasher` (free plan, `web/` folder, `node server.js`, health check `/healthz`). Every push to the branch Render watches deploys it.
2. Optional but recommended: create a free Upstash Redis database and set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` on the service. Without them, sync data (linked devices, shared stats) is kept in memory and is lost whenever the free server sleeps. Keys are prefixed `tc:`, so a database shared with another app is fine.
3. The service runs at `https://trivia-clash-bykk.onrender.com`. If that address ever changes, change `TC_SERVER_URL` in `ios/project.yml` and rebuild the app. An empty value hides online play and sync in the app.

The free plan sleeps after 15 minutes without visitors; the first visit then takes up to a minute. The website and the app both say "Waking up the game server" while that happens. Rooms live in the server's memory, so a deploy or restart ends running games.

## Rules shared with the app

- Same scoring (1,000 + up to 250 speed + 50 per streak answer up to 200, ×2 finale), timings (3 s countdown, 10 s answer window, 7 s reveal), room codes (no O, 0, I, 1 or L) and team rules.
- The server sends each player the same `PlayerView` JSON a nearby host sends (`ios/TriviaClash/Engine/Models.swift`), with the player's own answer order and no answer until the round closes. `ios/TriviaClashTests/OnlineProtocolTests.swift` decodes views made by the server engine.
- Fair timing: each answer's reaction time is measured on the player's device from when the question appeared, and accepted if it fits the server's clock (network allowance up to 400 ms, from measured round trips).
- The question list comes from the same source files: `python3 scripts/questions.py build` writes both the app bundle and `web/data/questions.json`.

## WebSocket protocol (`/ws`, version 1)

All messages are JSON objects with a type `t`.

Client → server:

| `t` | Fields | |
|---|---|---|
| `hello` | `v: 1, playerId, secret, name, avatar, seen[]`, and either `code` (join) or `create: { mode, settings }` | First message. `secret` is random per session; reconnecting with the same `playerId` needs the same secret, so nobody can take over a seat. |
| `ready` | `ready` | Lobby |
| `team` | `target, team` | Pick a team (host can move others) |
| `shuffle`, `start`, `skip`, `rematch` | | Host actions (`skip` = next question in solo) |
| `settings` | `settings, mode?` | Host, lobby |
| `kick` | `target` | Host |
| `submit` | `round, choice, elapsedMs` | `choice` is the position shown to this player |
| `ping` / `pong` | `sentAt` | Clock sync and round-trip measurement |
| `leave` | `endForAll?` | A host leaving hands the room to another player |

Server → client: `welcome { playerId, code, serverNow }`, `state { view }`, `submitResult { round, outcome }`, `pong { sentAt, serverNow }`, `ping { sentAt }`, `notice { message }`, `rejected { reason }`, `closed { reason }`.

Limits: 12 players a room, 400 rooms, 40 messages a second per connection, 30 new rooms an hour per IP. A room closes after 10 minutes with nobody connected (solo: 1 minute) and after 12 hours in any case.

## HTTP API

| | |
|---|---|
| `GET /api/version`, `GET /healthz` | Status |
| `GET /api/meta` | Question counts per category and difficulty (the website's setup screen) |
| `GET /api/rooms/:code` | 200 if an online room with this code is running (the app's Join box checks nearby and online at once) |
| `POST /api/sync/register` | `{ name, avatar, kind: app\|web, label, stats }` → `{ token, player }`: turns sync on with this device |
| `GET /api/sync/me` | `Authorization: Bearer <token>` → `{ player }` |
| `PUT /api/sync/profile` | `{ name, avatar, at }`: newest change wins |
| `PUT /api/sync/stats` | `{ stats }`: this device's own totals |
| `POST /api/sync/link` | → `{ code, expiresInSec }`: 6-character one-time code, 10 minutes |
| `POST /api/sync/claim` | `{ code, kind, label, stats }` → `{ token, player }`: joins the player that showed the code |
| `DELETE /api/sync/device` | Removes this device (its stats leave the totals) |

`player` = `{ id, name, avatar, profileAt, totals, devices[] }`. Each device keeps its own stats; `totals` adds up games, answers and wins and takes the best streak and best scores, so nothing is counted twice. Tokens are stored only as SHA-256 hashes; at most 10 devices per player.

## Testing

```
cd web && npm install && npm test     # engine rules + a full 2-player match, solo and sync over real sockets
node server.js                        # http://localhost:3000
```

CI: `.github/workflows/web.yml` runs the tests on every change under `web/`.

# Krikbuzz Live

[Live match](https://krikbuzz-live-j959.onrender.com) · [Health check](https://krikbuzz-live-j959.onrender.com/api/health) · [Architecture](ARCHITECTURE.md) · [Deployment](DEPLOYMENT.md)

Delhi Falcons and Mumbai Waves play a simulated five-over match. A new delivery arrives every 2.5 seconds. The match ID stays `demo` across rounds, so a fan can reconnect with a single sequence number even if a new match has started.

React and Vite power the mobile interface. One Node.js process serves the app, Express API and WebSockets using `ws`. MongoDB stores deliveries, accounts, sessions, predictions, chat, innings reviews and push subscriptions. No external cricket feed is required.

## Try the live demo

1. Open **Scorecard** and watch the legal ball count. A wide or no-ball adds an event without advancing the legal delivery count. The feed lets you filter by innings, wickets and boundaries.
2. Under **Ask the match**, try “Who is the top scorer?” or “Score kya hai?” Check the round and sequence shown with the answer. A question about the future winner should produce a refusal.
3. For a **fan test login**, choose **Sign in → Sign up** and use a fresh test email and a unique password. There are no shared credentials. Sign in again after logging out. Reload to confirm the session survives. Use a private window for a second account because tabs in the same profile share a session.
4. In **Fan zone**, predict the next eligible over and send a message. A second fan should see the chat and leaderboard update without refreshing.
5. In **History**, compare the cricket result with the prediction winner. The last six completed rounds are visible, with three highlights per completed innings.

### How predictions work

A fan can submit one pick per round, innings and over. The first delivery locks the over, even if it is a wide. Scoring runs after six legal balls or at innings end. An exact pick earns 10 points, an adjacent bucket earns 3 and the remaining bucket earns 0. For an eight-run over, the picks `0-5`, `6-10` and `11+` earn 3, 10 and 3 points respectively.

History sums scored picks within one round. All fans tied for the highest total share the win. Void picks are excluded. The live leaderboard combines points across rounds.

## Run locally

Use Node.js 20.19 or later and npm. In Windows Command Prompt or a shell, run these commands from a fresh checkout.

~~~sh
git clone https://github.com/anandkprajapati123/krikbuzz-live.git
cd krikbuzz-live
npm ci
npm run setup
npm test
npm start
~~~

Setup creates a private root `.env` with a random JWT secret and preserves an existing file. See [.env.example](.env.example) for supported settings. A blank `MONGODB_URI` starts local MongoDB with persistent data under `.data/mongo`. The first run may download MongoDB 7.0.24. Tests use a temporary database and controlled model responses. Run `npm run test:engine` for scoring tests without MongoDB.

Open [the local app](http://127.0.0.1:5000). Keep the server running and use a second terminal in the repository root.

~~~sh
npm run smoke
npm run test:live
~~~

The smoke check compares the scoreboard with the replay API. The live check opens 50 sockets, measures four deliveries and reconnects a client after two missed balls. If the connection is refused, check that the first terminal has printed the listening URL. For a port conflict, stop the previous server before restarting.

**Local admin test.** Register a test fan locally. Stop the server with Ctrl+C and run the following against that same development database, replacing the example with your registered address. Sign back in and open the account menu to use **Simulate one ball**. Public signup always creates a fan.

~~~sh
npm run admin -- your-test-email@example.com
npm start
~~~

## How the match stays in sync

- [Simulator](backend/src/services/simulator.js) saves the delivery before publishing it. The [score engine](backend/src/services/scoreEngine.js) counts runs, wickets and legal deliveries separately.
- [WebSocket hub](backend/src/websocket/hub.js) queues incoming deliveries during replay. [React match state](frontend/src/useMatch.js) resumes from the last contiguous sequence and ignores duplicates. The [replay test](backend/tests/live.test.js) deliberately delays catch-up while new events arrive.
- [Browser sessions](backend/src/browserSession.js) last up to 24 hours. An HttpOnly, SameSite=Strict cookie holds a random session ID. Production adds Secure. MongoDB stores its digest and expiry. On reload the [client](frontend/src/useSession.js) requests the current profile. Online logout deletes the session and expires the cookie. The separate API login still returns a Bearer token.
- [Prediction rules](backend/src/services/predictionRules.js) and the [database indexes](backend/src/models/index.js) enforce the submission window and uniqueness. The server checks account roles on protected operations.

## AI configuration and limits

Set `GROQ_API_KEY` in the private server environment. [Groq Console](https://console.groq.com/keys) issues keys. The default `GROQ_MODEL` is `openai/gpt-oss-20b`. Set `GROQ_FALLBACK_MODEL=openai/gpt-oss-120b` to try the alternate model when the primary is rate limited. Both models can run out of quota. An alternative chat-completions endpoint can use `CHAT_LLM_URL`, `CHAT_LLM_MODEL` and `CHAT_LLM_KEY` with the Groq key unset. Restart after changing settings.

| Feature | Data and behaviour |
| --- | --- |
| [Commentary](backend/src/services/commentary.js) | A local line ships with each delivery. Validated model wording can update the same sequence asynchronously. Repeated outcomes reuse approved phrases. |
| [Ask the match](backend/src/services/ask.js) | The model classifies a question. The server checks the topic and calculates numbers from saved deliveries at a fixed sequence. The cache holds up to 128 classifications. Each answer uses current match facts. Unsupported wording, unavailable facts and future results can be refused. |
| [Chat](backend/src/community.js) | Each account gets five valid-length, nonempty attempts per rolling ten seconds. Rejected messages count. A sixth attempt returns 429. Blocked content returns 422. If configured moderation cannot verify a message, the server returns 503. Neither rejection is saved or broadcast. |
| [Innings review](backend/src/insights.js) | The model selects highlights from recorded facts. Local selection is available when the model cannot respond. |

With no model configured, local commentary, supported statistical answers and highlights remain available. The local chat word filter has limited coverage. Configured providers may receive questions, chat text, normalized ball facts or highlight choices. Keep personal information out of test inputs.

`npm run ai:check` sends five synthetic provider checks covering commentary, questions, friendly chat, threats and highlights. `npm run ai:probe` sends one friendly example to the 120B model. Both consume real quota. A successful probe confirms a single request.

## Offline, voice and wicket alerts

- After an online visit, switch the browser offline and reload. The cached scorecard is read-only and shows its timestamp and sequence. Restore the connection to catch up.
- In a compatible browser, dictate a question with the microphone and review the transcript before submitting. Speech recognition may use the browser vendor's service. Typed input remains available.
- To configure Web Push locally, stop the app and run `npm run push:setup -- mailto:your-contact@example.com` with a real contact address. Restart with the generated VAPID settings. In a supported browser on localhost or HTTPS, sign in and enable alerts from the bell. Check for the dismissed player when a wicket falls. Alerts persist after logout, so disable them on shared devices.

## Deployment

Use one always-on web service with HTTPS and WebSocket upgrades at `/ws`. Set the build command to `npm ci --include=dev && npm run build` and start command to `npm run serve`. The host supplies `PORT`. Set `NODE_ENV=production`, a private `JWT_SECRET` of at least 32 characters, a dedicated `MONGODB_URI` including its database name, and the model settings. Allow the service's outbound addresses in Atlas. Keep local testing on a separate database so two simulators cannot write the same match.

`npm run check:deploy` checks settings without contacting Atlas or Groq. Set `TRUST_PROXY_HOPS` only for a verified proxy path. For local Atlas SRV lookup problems, `ATLAS_DNS_SERVERS` accepts comma-separated DNS server IP addresses outside production. Keep secrets, local databases and private keys out of Git.

**Scaling limit.** WebSocket connections and fan-out live in a single process. Redis pub/sub across two instances is unimplemented. Scaling out would require one authoritative simulator, shared rate limits and distribution of persisted events to each hub. A larger load test should measure outbound bandwidth, slow clients and simultaneous replay requests.

## Verification on 25 December 2026 (IST)

Codex checked the local build and the [Render deployment](https://krikbuzz-live-j959.onrender.com) for revision `5c079c4`.

| Check | Observed result |
| --- | --- |
| Local automated tests | 48 of 48 passed. The Vite production build succeeded. |
| Local browser with a temporary database | Login survived reloads. The prediction remained visible. Logout propagated across tabs. The offline scorecard loaded and the online session returned after reconnect. |
| Hosted HTTP | Health returned 200. The anonymous browser session returned 200 with a null user and no-store caching. Signed-in reload was tested locally. |
| Hosted smoke | The scoreboard advanced from sequence 3858 to 3860. The new deliveries were 2,500 ms apart. |
| Hosted WebSockets | All 50 clients received sequences 3879–3882, giving 200 of 200 deliveries. Estimated slowest receipts per ball were 214.5, 208.5, 207.5 and 216.5 ms. |
| Hosted reconnect | The disconnected client received both missed balls in order before the next live ball. |
| Hosted provider | The status endpoint reported a connected Groq fallback. On the preceding revision `f9e4a63`, the model-assisted top scorer answer at sequence 3419 matched the replay (A. Dev, 9 runs). A future result was refused. |

The WebSocket check used an outbound proxy. It estimated clock offset from the fastest health request (199 ms round trip). Timing runs from server event creation through database insertion and receipt by the Node client, excluding browser rendering. This short sample cannot establish sustained latency or uptime. Device microphone recognition and actual push delivery remain unverified in these checks.

Repeat the hosted checks from the repository root.

~~~sh
npm run smoke -- https://krikbuzz-live-j959.onrender.com
npm run test:live -- https://krikbuzz-live-j959.onrender.com
~~~

## Implemented API contract

| Method | Path | Inputs and behaviour |
| --- | --- | --- |
| GET | /api/health | Returns {"status":"ok"} |
| POST | /api/auth/signup | JSON email, password and name. Returns a fan user and token, HTTP 201 |
| POST | /api/auth/login | JSON email and password. Returns user and token |
| POST | /api/auth/browser/signup or /api/auth/browser/login | Same credentials as above. Sets the browser session cookie and returns user and remainingMs |
| GET | /api/auth/browser/session | Restore current profile or return a null user |
| POST | /api/auth/browser/logout | Delete the current browser session and expire its cookie |
| GET | /api/matches | Returns matches array with the current demo snapshot and sequence |
| GET | /api/matches/demo/balls?since=12 | Returns balls with seq greater than 12 in ascending order |
| POST | /api/matches/demo/predictions | Bearer token and JSON innings, over, bucket. Optional roundId guards against stale UI. Returns 201. Duplicate or locked picks return 409 |
| GET | /api/matches/demo/predictions | Bearer token. Returns the signed-in user's latest picks and nextPrediction |
| GET | /api/matches/demo/leaderboard | Top 50 users ordered by total points and exact picks, then by name and ID |
| POST | /api/matches/demo/chat | Bearer token and JSON text, 1–280 characters. Returns 201 on approval |
| GET | /api/matches/demo/chat | Latest 50 messages in chronological order and the moderation mode |
| POST | /api/matches/demo/ask | JSON {"question":"Who is the top scorer?"} returns {"answer":"..."}. Up to 240 characters, 20 requests per minute per IP. Response headers X-Match-Round, X-Match-Seq and X-Answer-Source identify the snapshot and source |
| GET | /api/matches/demo/history | Last six completed rounds, current first innings once completed and AI provider status without credentials |
| GET | /api/matches/demo/alerts | Public push key, or null when disabled |
| POST | /api/matches/demo/alerts | Bearer token, JSON action (enable, disable or status) and subscription for this browser |
| POST | /api/matches/demo/simulate | Authorization header with Bearer followed by a space and the admin token. Adds one delivery |
| WS | /ws?matchId=demo&since=12 | Plain WebSocket. Every ball after 12 in order, then live events. |

Append &events=1 to the WebSocket URL to also receive chat, leaderboard, commentary and review events. Plain clients remain compatible. The ball stream uses one JSON message per event. Each contains type equal to ball, seq, matchId, roundId, innings, over, ball, batter, bowler, outcome, runs, extras, isLegal, isWicket and timestamp. Deliveries include commentary and commentarySource. A commentary event updates the matching seq and never advances the score. The matches response also includes firstSeq, the first sequence of the current round.

Use JSON request bodies. The demo uses five overs per innings. The over field is one-based. A ball field identifies the next legal delivery slot and may repeat on an extra. Only seq uniquely orders deliveries. Inspect a short range by setting since to roughly five below the latest sequence.

Browser session routes require the same-origin header `X-Krikbuzz-Client: web`. The browser includes the current user ID in `X-Krikbuzz-User` for protected actions to prevent a stale tab from acting as a different user. External API clients can use `Authorization: Bearer <token>` from the standard login or signup route.

## AI usage log

ChatGPT and Codex generated substantial portions of the application, tests, fixes and documentation from the competition brief and follow-up debugging reports.

| Stage | AI-assisted work |
| --- | --- |
| Core match | Express routes, authentication, MongoDB models, scoring, simulator, initial preview and tests |
| Live client | React interface, WebSocket delivery and replay, reconnection logic and load checks |
| Fan features | Prediction locking and scoring, chat, moderation, leaderboard and integration tests |
| Match insights | Groq integration, grounded answers, commentary validation, highlights and history |
| Deployment and fixes | Offline scorecard, voice input, push support, configuration checks, quota handling, session persistence, browser testing and hosted verification |

The participant applied project updates on Windows, ran API and live checks, experimented with simulator timing, configured Atlas and Groq, tested model access after an HTTP 404 and rate limiting, pushed the repository to GitHub and deployed to Render. Reported issues included Atlas connectivity, simulator timing and logout on refresh. The checks above distinguish local tests from observations on the public deployment.

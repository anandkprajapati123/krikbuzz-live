# Krikbuzz Live • Day 3

A mobile-first T5 cricket match centre for India AI Open. Delhi Falcons and Mumbai Waves play an automated demo every 2.5 seconds per delivery. A single Node process serves React, REST and plain WebSockets. All scoring runs locally without an external cricket API.

## What works

- A live score, over chips, chase target, current and required run rates, complete batting and bowling scorecards, and a runs-by-over chart.
- Ball-by-ball feed with innings, wicket and boundary filters. Sounds for boundaries and wickets are opt-in.
- Signup, login, fan and admin permissions, MongoDB persistence, automatic reconnect, ordered replay and connection states.
- Fan zone supports live per-match chat, one prediction per over, automatic scoring, recent picks and a live leaderboard across simulated rounds.
- Local chat filtering works out of the box. A configurable LLM moderation path is included. Its provider responses have been mocked in automated tests. Real LLM verification, commentary, match Q&A, final accessibility checks, deployment and hosted load testing are pending.

## Upgrading from Day 2

Apply the Day 3 patch once in the original repository as described in the download. Keep your existing .env and .data. Then run npm ci, npm test and npm start from the root. The prestart script builds React. There is no separate frontend install or second server. Stop and restart after editing React, or run npm run build and refresh the page. A page refresh resets the in-memory login.

## First run on Windows

Extract the ZIP first. In VS Code choose **File → Open Folder** and select the folder containing package.json. Use one terminal at this root for all npm commands. Node.js 20.19 or later is required. If PowerShell blocks npm.ps1, use the Command Prompt terminal in VS Code.

~~~sh
node -v
npm ci
npm run setup
npm test
npm start
~~~

Setup creates a private .env with a random JWT secret. Running setup again preserves the existing file. If you created .env manually, make sure JWT_SECRET is populated. The first test or start downloads a MongoDB binary once. Internet access and room for the database are required. Allow a few minutes on a slow connection.

Open [the match centre](http://127.0.0.1:5000). The score or sequence should change every 2.5 seconds. Register a disposable test account, log out, then log in. The page holds the token in memory and signs out on refresh. There are no shared test credentials.

In a **second terminal** at the same root, run the following with the server running.

~~~sh
npm run smoke
npm run test:live
~~~

The smoke test takes about six seconds. The live test connects 50 local clients, timestamps four live deliveries per client, then disconnects one client for two deliveries. It checks ordered catch-up followed by the next live ball. Expect roughly 18 seconds at normal pace. It does not create users. The measurement starts at server event creation and ends when the Node client parses the event, including the database insert. It excludes DOM rendering and external network latency.

## Browser checks

Open two tabs and compare the sequence under Innings stats. In one tab select Offline in browser developer tools for 6–8 seconds. Restore networking. In the Network panel select WS. The new connection should use the last received sequence. Compare both tabs again. The first tab should catch up without a refresh. Select Scorecard, change the feed filters and try the optional sound toggle.

## Try the Fan zone

1. Sign in and open **Fan zone**. Choose 0–5, 6–10 or 11+ and press **Lock prediction**. Your next eligible over appears automatically.
2. The start of the over closes submissions, even for a wide or no-ball. Wait for six legal balls or the innings to end. The prediction moves from Pending to a result. A correct bucket earns 10 points, a neighbouring bucket earns 3 and the other bucket earns 0.
3. Open another tab. A message sent from the first tab appears in the second without a refresh. Inspect the leaderboard after scoring. New users appear after their first scored over.
4. The Fan zone shows the most recent 50 messages and your last 15 predictions. Each account gets five nonempty, valid-length chat attempts in a rolling ten-second window, including messages that are rejected after moderation. A sixth attempt returns HTTP 429. A blocked message returns HTTP 422 and is never saved or broadcast.

## Chat moderation configuration

The UI displays Local filter when all three settings are blank. It uses a small word list for development and can miss abuse or block ordinary speech. This alone does not satisfy the competition AI moderation requirement.

To enable LLM moderation, set CHAT_LLM_URL to a trusted HTTPS chat-completions endpoint, CHAT_LLM_MODEL to its model ID and CHAT_LLM_KEY to your provider key if required. Set them in the private server .env or deployment settings and restart. No changes are required for the local demo. Do not put keys in .env.example. After the rules check, the server sends the chat text and moderation instructions to that provider. The user profile and JWT are excluded. An ALLOW response publishes the message. BLOCK returns 422. Missing, unexpected or late provider responses return 503 without posting the message. Before public use verify both branches with the actual provider.

## Local database and Atlas

- With MONGODB_URI blank, development starts a local MongoDB process bound to loopback. WiredTiger stores data under .data/mongo. Stop the app with Ctrl+C before restarting it or promoting an admin. Do not run two processes against this folder.
- To use Atlas, put a dedicated connection URI including a database name in the private .env, configure network access for your own IP and restart. Keep credentials out of screenshots and commits. Switching the URI changes databases without copying existing data.
- Production requires MONGODB_URI and JWT_SECRET. The local development helper is a dev dependency. Run one simulator instance only.
- Tests use a temporary database independent of .env or Atlas. If the binary download is unavailable, run npm run test:engine for pure scoring tests. For an installed compatible MongoDB binary, the helper also accepts the MONGOMS_SYSTEM_BINARY environment variable in your terminal.
- For EADDRINUSE, stop the previous server or change PORT in .env. If the database folder is locked, close the other local instance. Keep .data outside cloud sync when possible. Avoid deleting it as that removes your match history.

## Try the roles

1. Click Sign in, choose Sign up and register. Click your name and confirm the role is fan.
2. Stop the server. Run the command below using the registered email of a test account you own.
3. Start again, log in, click your name and choose **Simulate one ball**. This operator-only command is the only way provided to grant admin privileges.

~~~sh
npm run admin -- your-test-email@example.com
npm start
~~~

## Implemented API contract

| Method | Path | Inputs and behaviour |
| --- | --- | --- |
| GET | /api/health | Returns {"status":"ok"} |
| POST | /api/auth/signup | JSON email, password and name. Returns a fan user and token, HTTP 201 |
| POST | /api/auth/login | JSON email and password. Returns user and token |
| GET | /api/matches | Returns matches array with the current demo snapshot and sequence |
| GET | /api/matches/demo/balls?since=12 | Returns balls with seq greater than 12 in ascending order |
| POST | /api/matches/demo/predictions | Bearer token and JSON innings, over, bucket. Optional roundId guards against stale UI. Returns 201. Duplicate or locked picks return 409 |
| GET | /api/matches/demo/predictions | Bearer token. Returns the signed-in user's latest picks and nextPrediction |
| GET | /api/matches/demo/leaderboard | Top 50 users ordered by total points and exact picks, then by name and ID |
| POST | /api/matches/demo/chat | Bearer token and JSON text, 1–280 characters. Returns 201 on approval |
| GET | /api/matches/demo/chat | Latest 50 messages in chronological order and the moderation mode |
| POST | /api/matches/demo/simulate | Authorization header with Bearer followed by a space and the admin token. Adds one delivery |
| WS | /ws?matchId=demo&since=12 | Plain WebSocket. Every ball after 12 in order, then live events. |

Append &events=1 to the WebSocket URL to also receive chat and leaderboard events. Plain clients remain compatible. The ball stream uses one JSON message per event. Each contains type equal to ball, seq, matchId, roundId, innings, over, ball, batter, bowler, outcome, runs, extras, isLegal, isWicket and timestamp. The matches response also includes firstSeq, the first sequence of the current round.

Use JSON request bodies. The demo uses five overs per innings. The over field is one-based. A ball field identifies the next legal delivery slot and may repeat on an extra. Only seq uniquely orders deliveries. Inspect a short range by setting since to roughly five below the latest sequence.

## Check your understanding before committing

- In backend/src/services/scoreEngine.js trace the sequence 1, 4, 0, W, 2, WD, 0. Seven events contribute eight runs, one wicket and six legal balls. The run rate is 8.00. Find the automated test for this case.
- Add a test of your own. Try a no-ball followed by a wide and a six. Predict the runs, legal balls, free-hit flag and sequence before running it.
- In backend/src/auth.js explain why passing role=admin at signup has no effect. In simulator.js find where the state changes after the database write.
- Stop and start again. Check that the sequence resumes. The client passes that same number as since on reconnect.

## Code walkthrough

| File | What to trace |
| --- | --- |
| backend/src/services/simulator.js | A ball is persisted before subscribers are notified. |
| backend/src/websocket/hub.js | Each reconnect has a private queue while the database cursor reads missed balls. |
| frontend/src/useMatch.js | Bootstrap the round once, apply contiguous events, ignore duplicates and reconnect. |
| frontend/src/Match.jsx | Calculate player statistics, filter the event feed and render each view. |
| backend/tests/live.test.js | Pause replay deliberately, produce two new events and check the final order. |

## Day 3 walkthrough

- Find nextPrediction in the match API. Explain how a wide can lock an over while the legal ball count stays the same.
- In backend/src/models/index.js, locate the compound unique index. Explain why roundId is needed when the same demo restarts.
- In backend/src/services/predictions.js, trace an over scoring 8 runs with picks 0-5, 6-10, 11+. The respective scores are 3, 10 and 3.
- In backend/src/community.js, trace why two tabs logged into the same account share one rate limit. Verify that a rejected chat message never reaches either browser.

## Deployment preparation

Run this as a single always-on web service supporting WebSocket upgrades. Use a persistent external MongoDB database, one instance and one simulator. Build from the repository root with npm ci --include=dev && npm run build. Start with npm run serve. Set NODE_ENV=production, a private JWT_SECRET and MONGODB_URI through the hosting provider. The service uses PORT from the environment. Serve HTTPS and allow WSS at /ws on the same host. Check /api/health and the UI in a private browser window. Configure forwarding and authentication rate limits to suit the actual proxy before launch. Do not publish credentials, local test data or .env.

Keep genuine commits and note your own changes in the AI usage log. Do not mark the competition declaration until it accurately reflects your work.

## AI usage log

| Stage | Assistance | Personal work to record |
| --- | --- | --- |
| Day 1 | ChatGPT/Codex generated the initial server, score engine, auth, database integration, preview, tests and documentation from the supplied brief and ran local checks. | Add your actual review, tests, changes and decisions before submitting. |
| Day 2 | ChatGPT/Codex implemented the React client, shared scoring, WebSocket replay, integration tests and local 50-client check. | Record your review, experiments, edits and deployment results. |
| Day 3 | ChatGPT/Codex generated prediction logic, chat, configurable moderation, leaderboard, UI and integration tests. The external LLM was mocked. | Document your own code review, modifications, live provider tests and outcomes. |

Update this log as you work. Only sign the authorship declaration if it accurately reflects your work and the competition rules.

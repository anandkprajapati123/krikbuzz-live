# Krikbuzz Live • Day 5

A mobile-first T5 cricket match centre for India AI Open. Delhi Falcons and Mumbai Waves play an automated demo every 2.5 seconds per delivery. A single Node process serves React, REST and plain WebSockets. All scoring runs locally without an external cricket API.

## What works

- A live score, over chips, chase target, current and required run rates, complete batting and bowling scorecards, and a runs-by-over chart.
- Ball-by-ball feed with innings, wicket and boundary filters. Sounds for boundaries and wickets are opt-in.
- Signup, login, fan and admin permissions, MongoDB persistence, automatic reconnect, ordered replay and connection states.
- Fan zone supports live per-match chat, one prediction per over, automatic scoring, recent picks and a live leaderboard across simulated rounds.
- **Ask the match** answers from the current round's saved balls and labels the round and sequence. A verified AI line can replace the immediate local commentary without delaying a delivery.
- **History** keeps the last six completed rounds visible with match results, prediction winners and three highlights per innings. A result strip below the scoreboard links to the most recent final.
- A service worker loads the app offline after an online visit. A read-only scorecard shows the latest recorded time and sequence. The microphone button lets fans dictate and review a question in compatible browsers. Opt-in wicket alerts use Web Push with separate server configuration.
- Groq uses openai/gpt-oss-20b by default. Without a provider, deterministic match answers, commentary, highlights and a limited word filter work locally. See the hosted checks below. Real-device microphone and push checks are pending. This build runs one match server, without Redis.

## Hosted checks on 25 December 2026 (IST)

[Open the match centre](https://krikbuzz-live-j959.onrender.com) · [Health](https://krikbuzz-live-j959.onrender.com/api/health)

Codex ran these checks against the deployed Day 5 app **before** the quota changes. The simulator reported deliveries 1313 and 1314 exactly 2,500 ms apart. At seq 1347 the recorded deliveries agreed with runs, wickets, legal balls, overs and run rate.

| Check | Result of this run |
| --- | --- |
| HTTP | Home, health, matches, leaderboard, service worker and manifest returned 200. |
| Live WebSockets | 50 clients received all four balls (1338–1341). Estimated maxima were 231, 234, 228 and 228 ms respectively. |
| Reconnect | The disconnected client received both missed balls in order before the next live one. |
| Ask the match | The local answer at seq 1363 matched the replay (K. Iyer, 34 runs). A future prediction was refused. |
| Provider | Groq reported a 429 rate limit. Recent reviews used local highlights. Cached commentary does not establish current provider availability. |

The WebSocket client used the test environment's outbound proxy. The script estimates clock offset from the fastest health request (198 ms round trip here). Timing measures delivery through receipt of the message, excluding browser rendering. This sample does not guarantee future latency or uptime. Verify authenticated chat and predictions separately.

Repeat after deploying a change, with the local simulator stopped if it shares the same database.

~~~sh
npm run smoke -- https://krikbuzz-live-j959.onrender.com
npm run test:live -- https://krikbuzz-live-j959.onrender.com
~~~

## Upgrading from Day 4

Use the Day 5 patch on version 0.4.0 with the Groq fix already applied. Keep the existing .env and database. Run npm ci to install the locked Web Push dependency, then npm test and npm start from the repository root. Web Push is optional. No new AI key is required. See [deployment checks](DEPLOYMENT.md) for private configuration, hosted tests and final verification.

## Day 5 browser checks

1. Start the server, open the match and wait for several deliveries. In browser developer tools set Network to Offline. Reload the page normally. The last saved scorecard should remain visible with the delivery time and sequence. Restore networking and wait for Live. The browser can offer installation through its own menu or the Install Krikbuzz Live button.
2. Open Ask the match. Tap the microphone and say “Who is the top scorer?” in English. Check or edit the transcript and press the arrow to submit. The app does not record or store audio. Browser speech recognition may rely on an external service. Typed input remains available after a denial or unsupported voice request.
3. To opt into wicket alerts, stop the server and run the following once using your real contact email. The setup script adds only the three VAPID settings to the existing private .env. It refuses to overwrite previously configured keys.

~~~sh
npm run push:setup -- mailto:your-contact@example.com
npm start
~~~

4. Open the app on localhost or HTTPS in a browser supporting PushManager. Sign in, tap the bell and choose Turn on alerts. Allow notifications. When a wicket falls, check for the correct dismissed player. Turn alerts off from the bell after testing. The match repeats continuously. Alerts persist after logout, with one active browser per user. Only supported Apple, Mozilla, Google and Windows push endpoints are accepted. The bell is hidden when Web Push is unavailable or unconfigured.
5. Voice and push unit or browser simulations do not prove real-device notification delivery or speech recognition. Verify these on the final URL before claiming them on the submission form.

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

Open [the match centre](http://127.0.0.1:5000). The score or sequence should change every 2.5 seconds. Register a disposable test account, log out, then log in. After signing in, reload and check that your account and predictions remain available. Browser sessions last up to 24 hours from login. Sign out while online, then reload to check that the account stays signed out. If you used the earlier version, sign in once after the upgrade. There are no shared test credentials.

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

## Optional Groq fallback for rate limits

With a private GROQ_API_KEY in the local .env, run `npm run ai:probe` once. This sends one synthetic friendly chat example directly to openai/gpt-oss-120b. It prints the HTTP status and available quota headers. It does not start the simulator. A passing result confirms that one request succeeded. It cannot guarantee a separate daily quota or continued access.

If the probe passes and the account has capacity, keep `GROQ_MODEL=openai/gpt-oss-20b` and optionally set `GROQ_FALLBACK_MODEL=openai/gpt-oss-120b` on the server. Leave this variable unset to disable fallback. Both models use the same Groq account and can consume its quota. Do not share keys. Avoid restarting a running demo unnecessarily because in-memory caches reset.

## Enable AI and verify the connection

1. Create a key at [Groq Console](https://console.groq.com/keys). Add the line below to your existing **root .env** file. Replace the placeholder. Keep JWT_SECRET and the rest of your settings. Only the Node server reads these settings. Keep the real key out of .env.example, frontend code, screenshots, commits and chat.

~~~dotenv
GROQ_API_KEY=replace_with_your_private_key
~~~

2. Run the following from the project root. The AI check sends five synthetic examples to the configured provider. It runs independently of the web server and consumes real provider quota. It exits with an error if the model is missing or any check falls back. npm test uses isolated temporary MongoDB and local test doubles and needs no key.

~~~sh
npm run ai:check
npm start
~~~

3. Expect PASS for ball commentary, Ask the match, friendly chat, threat moderation and highlight selection. Check the configured model, key and provider quota on failure. An HTTP 429 means the provider is rate limiting requests. Wait before retrying. Restart the app after changing .env. If you see ECONNREFUSED when testing the web service, keep npm start running in the first terminal and wait for the server URL before running test:live in a second one.
4. Default model **openai/gpt-oss-20b** can be overridden with GROQ_MODEL. See the [Groq quickstart](https://console.groq.com/docs/quickstart) and [model list](https://console.groq.com/docs/models). For an alternative provider, leave the Groq settings empty. Set CHAT_LLM_URL to a trusted HTTPS chat-completions endpoint or a local server at http://127.0.0.1:PORT/v1/chat/completions, CHAT_LLM_MODEL to its ID and CHAT_LLM_KEY if needed. A local model server and weights are separate from this repository.
5. Provider requests contain a question, chat text, normalized delivery facts or numbered highlights depending on the feature. Account credentials and JWTs stay on the server. Avoid personal data in questions or chat. Moderation runs the word filter first. A model decision of ALLOW permits posting. BLOCK returns HTTP 422. If configured moderation cannot verify a message, the server returns 503 without saving it. The no-key word list is a development aid and can miss abuse.

## Day 4 walkthrough

- Open **Overview → Ask the match**. Try “Who is the top scorer?”, “How many runs in over 1?”, “Score kya hai?” or “How many runs do Mumbai need?” during the chase. Try “What will the final score be?” to see a refusal. Questions cover selected cricket stats in English and some Hinglish phrases. Ask one question at a time. Exact player names such as A. Dev match the simulated roster. Unsupported wording can be refused even for a fact available in the scorecard.
- The model classifies a question into a constrained topic. The server uses stored deliveries up to a captured sequence for every number. The answer shows the round and sequence so it stays interpretable when another ball arrives. Local stats and AI-assisted answers are labeled separately.
- Watch **Ball by ball**. A local line is available immediately. AI badges mark validated model-assisted wording. Identical outcomes reuse verified phrasing with the actual batter and bowler. A malformed response cannot add a shot direction, pace or invented name. Older Day 3 balls retain their original labels.
- Open **History** after the first innings. Three highlights are selected from verified facts. At the end of the round, the result strip appears below the scoreboard. History lists the team result and the prediction winner separately. All participants tied for the highest sum of scored points in that round share the win, including a tie at zero. Void picks are excluded. With no scored picks, the UI says so. The Fan zone leaderboard still spans all rounds.
- For a demo, use a normal window and an incognito window for two different accounts. Tabs within one profile share a session. Pick the same bucket for the same over and avoid other picks in that round. If those are the only scored picks, both names should appear as joint winners. Refresh after the next round starts to confirm persistence.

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

Append &events=1 to the WebSocket URL to also receive chat, leaderboard, commentary and review events. Plain clients remain compatible. The ball stream uses one JSON message per event. Each contains type equal to ball, seq, matchId, roundId, innings, over, ball, batter, bowler, outcome, runs, extras, isLegal, isWicket and timestamp. Day 4 deliveries add commentary and commentarySource. A commentary event updates the matching seq and never advances the score. The matches response also includes firstSeq, the first sequence of the current round.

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

Run this as a single always-on web service supporting WebSocket upgrades. Use a persistent external MongoDB database, one instance and one simulator. Build from the repository root with npm ci --include=dev && npm run build. Start with npm run serve. Set NODE_ENV=production, a private JWT_SECRET and MONGODB_URI through the hosting provider. Configure a private GROQ_API_KEY or alternative model settings. Verify provider quotas for a continuously running demo and test moderation with the deployed server. The service uses PORT from the environment. Serve HTTPS and allow WSS at /ws on the same host. Check /api/health and the UI in a private browser window. Configure forwarding and authentication rate limits to suit the actual proxy before launch. Do not publish credentials, local test data or .env.

Keep genuine commits and note your own changes in the AI usage log. Do not mark the competition declaration until it accurately reflects your work.

## AI usage log

Codex helped fix sign-out on reload and added tests for refresh, expiry, session rotation and logout. Browser checks used a temporary local database. Verify the deployed version after updating Render.

Codex prepared the optional 429 fallback, the one-request probe and automated tests with simulated provider replies. Verify model access and the hosted deployment independently.

On 25 December, Codex ran hosted checks, diagnosed provider rate limiting and prepared a change to reuse question labels and highlight categories. The patched local build and 40 tests passed with controlled AI responses. Recheck the deployed version and provider quota after release.

Day 5 assistance included offline scoring, microphone input, opt-in Web Push, deployment scripts, documentation and local tests generated with ChatGPT/Codex. Browser tests simulated recognition and push enrollment. Server tests prepared an encrypted notification locally without contacting a push provider. Record the actual hosted and device tests below after running them.

| Stage | Assistance | Personal work to record |
| --- | --- | --- |
| Day 1 | ChatGPT/Codex generated the initial server, score engine, auth, database integration, preview, tests and documentation from the supplied brief and ran local checks. | Add your actual review, tests, changes and decisions before submitting. |
| Day 2 | ChatGPT/Codex implemented the React client, shared scoring, WebSocket replay, integration tests and local 50-client check. | Record your review, experiments, edits and deployment results. |
| Day 3 | ChatGPT/Codex generated prediction logic, chat, configurable moderation, leaderboard, UI and integration tests. The external LLM was mocked. | Document your own code review, modifications, live provider tests and outcomes. |
| Day 4 | ChatGPT/Codex implemented provider integration, guarded commentary, match questions, innings highlights, winner history, UI and tests. Automated tests use controlled responses. Local Qwen2.5 0.5B Instruct was used separately for real inference checks. | Record your changes, review of the guards, the model actually deployed and its test results. |

Update this log as you work. Only sign the authorship declaration if it accurately reflects your work and the competition rules.

# Krikbuzz Live • Day 1

A local, two-innings cricket simulator and authentication API for India AI Open. The included browser page is a development preview using HTTP polling. The competition build still needs React, WebSockets, predictions, chat, AI and deployment.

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

Open [the preview](http://127.0.0.1:5000). The score or sequence should change every 2.5 seconds. Register a disposable test account, log out, then log in. The page holds the token in memory and signs out on refresh. There are no shared test credentials.

In a **second terminal** at the same root, run the following with the server running.

~~~sh
npm run smoke
~~~

Expect PASS after about six seconds. The script reads health, observes two new deliveries and checks their sequence. It writes no user data.

## Local database and Atlas

- With MONGODB_URI blank, development starts a local MongoDB process bound to loopback. WiredTiger stores data under .data/mongo. Stop the app with Ctrl+C before restarting it or promoting an admin. Do not run two processes against this folder.
- To use Atlas, put a dedicated connection URI including a database name in the private .env, configure network access for your own IP and restart. Keep credentials out of screenshots and commits. Switching the URI changes databases without copying existing data.
- Production requires MONGODB_URI and JWT_SECRET. The local development helper is a dev dependency. Run one simulator instance only.
- Tests use a temporary database independent of .env or Atlas. If the binary download is unavailable, run npm run test:engine for pure scoring tests. For an installed compatible MongoDB binary, the helper also accepts the MONGOMS_SYSTEM_BINARY environment variable in your terminal.
- For EADDRINUSE, stop the previous server or change PORT in .env. If the database folder is locked, close the other local instance. Keep .data outside cloud sync when possible. Avoid deleting it as that removes your match history.

## Try the roles

1. Sign up on the preview and confirm the account says fan.
2. Stop the server. Run the command below using the registered email of a test account you own.
3. Start again, log in and click **Simulate one ball**. This operator-only command is the only way provided to grant admin privileges.

~~~sh
npm run admin -- your-test-email@example.com
npm start
~~~

## Day 1 contract

| Method | Path | Inputs and behaviour |
| --- | --- | --- |
| GET | /api/health | Returns {"status":"ok"} |
| POST | /api/auth/signup | JSON email, password and name. Returns a fan user and token, HTTP 201 |
| POST | /api/auth/login | JSON email and password. Returns user and token |
| GET | /api/matches | Returns matches array with the current demo snapshot and sequence |
| GET | /api/matches/demo/balls?since=12 | Returns balls with seq greater than 12 in ascending order |
| POST | /api/matches/demo/simulate | Authorization header with Bearer followed by a space and the admin token. Adds one delivery |

Use JSON request bodies. The demo uses five overs per innings. The over field is one-based. A ball field identifies the next legal delivery slot and may repeat on an extra. Only seq uniquely orders deliveries. Inspect a short range by setting since to roughly five below the latest sequence.

## Check your understanding before committing

- In backend/src/services/scoreEngine.js trace the sequence 1, 4, 0, W, 2, WD, 0. Seven events contribute eight runs, one wicket and six legal balls. The run rate is 8.00. Find the automated test for this case.
- Add a test of your own. Try a no-ball followed by a wide and a six. Predict the runs, legal balls, free-hit flag and sequence before running it.
- In backend/src/auth.js explain why passing role=admin at signup has no effect. In simulator.js find where the state changes after the database write.
- Stop and start again. Check that the sequence resumes. Day 2 will use that same number in WebSocket replay.

## First public commit

Create an empty public repository called krikbuzz-live on GitHub, without an initial README, license or .gitignore. After reviewing and testing the source, run these commands from the extracted project root. Replace YOUR_USERNAME before adding the remote.

~~~sh
git init -b main
git add .gitignore .env.example package.json package-lock.json backend README.md ARCHITECTURE.md
git status --short
git diff --cached --stat
~~~

Verify that .env, .data, node_modules and credentials are absent. Then commit only the work you have reviewed and can explain.

~~~sh
git commit -m "Build demo cricket engine, persistent replay API and fan authentication"
git remote add origin https://github.com/YOUR_USERNAME/krikbuzz-live.git
git push -u origin main
~~~

Keep genuine commits across the five working days. Do not backdate commits. For final submission, include the actual live URL, safe test access, feature status, measured latency results and updated architecture. Do not submit this starter as the finished entry.

## AI usage log

| Stage | Assistance | Personal work to record |
| --- | --- | --- |
| Day 1 | ChatGPT/Codex generated the initial server, score engine, auth, database integration, preview, tests and documentation from the supplied brief and ran local checks. | Add your actual review, tests, changes and decisions before submitting. |

Update this log as you work. Only sign the authorship declaration if it accurately reflects your work and the competition rules.

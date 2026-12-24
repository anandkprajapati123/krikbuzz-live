# Krikbuzz Live deployment and handoff

The React app, Express API, match writer and WebSocket hub share a single origin. Use one continuously running Node web service with WebSocket upgrades. Avoid idle shutdown and overlapping writers. A static-only frontend deployment cannot run this simulator.

## 1. Prepare private configuration

- Create a dedicated database, for example krikbuzz_live, and a database user limited to that database. Configure the database network allowlist for the application's actual egress addresses. For local checks allow your own current IP separately. See [Atlas connection instructions](https://www.mongodb.com/docs/atlas/connect-to-cluster/).
- Set MONGODB_URI to the complete connection string including the database name. Put the database name between the host slash and the question mark. Encode any reserved characters in the credentials. Do not paste the full URI in an issue or chat. A new database starts a fresh demo. Changing the URI does not migrate local users or scores.
- Keep a long random JWT_SECRET, identical across restarts. Use a separate secret for production. Supply GROQ_API_KEY privately and GROQ_MODEL=openai/gpt-oss-20b unless you have intentionally selected another supported model.
- For wicket alerts use VAPID_SUBJECT, VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY from the local push setup. Keep the key pair stable between releases. The browser only receives the public key. Browser permission and a working push service are also required.
- For direct development keep TRUST_PROXY_HOPS=0. Only change this when the host documents a fixed number of trusted proxies on every incoming route. A bad value can break per-IP limits. For mixed proxy paths configure trusted addresses in code before deploying. See [Express behind proxies](https://expressjs.com/en/guide/behind-proxies.html).

Check the local configuration with npm run check:deploy. It checks presence and basic formats without contacting any service. A blank local database URL correctly reports CHECK. Do not set NODE_ENV=production in the local .env while using the built-in local MongoDB.

## 2. Build and start

| Setting | Value |
| --- | --- |
| Service type | One always-on Node web service |
| Root | Repository root |
| Build command | npm ci --include=dev && npm run build |
| Start command | npm run serve |
| Health endpoint | /api/health |
| Node | 20.19+ or a compatible newer LTS |
| Runtime | NODE_ENV=production |
| Port | Use the service's PORT environment variable |
| Public transport | HTTPS for the site and WSS on /ws |

Keep .env, .data and node_modules out of the Git repository. Set secrets in the host's private settings. If the host rotates deployments, ensure only one process writes to the demo at a time.

## 3. Verify the deployed service

Run the following from the local project against your own deployment, replacing the example origin with the actual HTTPS origin. The scripts contact only public endpoints and do not send local credentials.

~~~sh
npm run smoke -- https://your-service.example
npm run test:live -- https://your-service.example
~~~

- Confirm /api/health returns {"status":"ok"} and the score advances every 2.5 seconds. The live test opens 50 sockets, checks four balls per client and tests ordered replay after a disconnect. Verify actual hosted latency separately from local results.
- In a private window sign up, log out and log in. Confirm an ordinary fan cannot simulate a delivery. Use a second account to verify chat, rate limiting and the same leaderboard. Never publish an administrator credential.
- Ask about the recorded score and try a future prediction. Confirm the score uses a saved sequence and the unsupported question gets a refusal. Check AI tags, an innings review, scorecard reload offline and opt-in wicket alerts.
- Refresh and restart the hosted process. Verify that seq continues and recorded results remain available. Confirm no private data appears in the repository or its history. Keep notes of your real test runs for the walkthrough.

## 4. Submission review

The competition screenshot specifies 27 December, 11:59 PM IST, with the link working through 31 January. Recheck the portal before submitting because the links lock on submission. Verify the public GitHub URL, hosted URL in incognito, setup steps, example environment, feature status, test login instructions, architecture diagram and AI usage log. Keep your own accurate development history. Confirm the authorship statement only if it is true.

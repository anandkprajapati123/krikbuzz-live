# Day 5 architecture

~~~mermaid
flowchart TD
    Page[React client] --> API[Express API]
    Page -->|Reconnect with since| Hub[WebSocket hub]
    Hub -->|Missed and live balls| Page
    Hub -->|Ordered cursor| Store
    Tick -->|Confirmed insert| Hub
    API --> Auth[Session or JWT and role check]
    Auth --> Sessions[(Browser sessions)]
    Auth --> Users[(Users)]
    Auth -->|Admin action| Tick[Simulator]
    Timer[2.5 second timer] --> Tick
    Tick --> Engine[Score engine]
    Engine --> Store[(Balls)]
    Store -->|On startup| Restore[Replay latest round]
    Restore --> State[In-memory scorecard]
    Tick -->|Only after insert| State
    API -->|Snapshot| State
    API -->|Ordered history| Store
~~~

## Data and guarantees

- Users store normalized unique email, name, password hash, role and timestamps. A token identifies the account. The server retrieves the current role from MongoDB for privileged requests.
- The API retains its Bearer JWT contract. The same-origin browser flow at /api/auth/browser uses a random 32-byte session ID in an HttpOnly, SameSite=Strict cookie. In production the cookie requires HTTPS and uses the __Host- prefix. Only its digest, user ID and expiry are stored in MongoDB. Browser sessions expire after 24 hours even if MongoDB has yet to delete the expired row. Signing out deletes that session. Each protected browser request checks the session and reads the current role, at the cost of an extra database lookup.
- Browser session routes require X-Krikbuzz-Client set to web. Requests with a cross-origin Sec-Fetch-Site value are rejected. Do not enable credentialed cross-origin requests for these routes. Authenticated browser requests also send X-Krikbuzz-User to detect an account switch between tabs. The cookie authenticates the request. The user ID alone grants no access. The React app restores the profile after reload or reconnect. While offline it shows the public scorecard. Sign-out requires a connection to revoke the session on the server.
- Each delivery stores matchId, seq, roundId, innings, over, ball, batter, bowler, outcome, total runs off the delivery, extras, legality, wicket flag and timestamp. In this simulation batter runs equal runs minus extras.
- A unique index on (matchId, seq) prevents duplicate sequence numbers. The (matchId, roundId, seq) index keeps startup reads scoped to a single round. The REST history streams every matching event in order with response backpressure.
- The simulator is the single writer. An in-flight write is shared if the timer and admin button overlap. The next score is computed on a copy and published in memory after the insert succeeds. On restart it replays the latest round from MongoDB. A fresh round increments roundId and continues the previous seq.
- This approach avoids two separate writes for each score and ball. It assumes a stable scoring model. Preserve rules or version them before changing the roster or match format on a database with existing rounds.

## Scope and trade-offs

Two fictional teams play five overs per innings. Wides and no-balls add one extra without consuming a legal ball. The only wicket is bowled. No-ball protection carries through a wide until the next legal delivery. Byes, runs off a no-ball, run-outs and other dismissal variants are outside this simulator. The hero resets at the next tick. The last final stays below the score and the last six completed rounds remain in History.

## Live updates and reconnect

The React hook gets firstSeq from the current match, requests the current round's history and uses the same pure scoring module as the server. For round 12 starting at seq 785 it reads only events after 784. This bounds normal page loads even with weeks of history. The client then opens /ws?matchId=demo&since=N where N is the last sequence it actually applied.

When the last received delivery is 105 and the server has advanced to 110, the hub does the following.

1. Attach a private queue before capturing the committed high-water mark, here 110.
2. Query MongoDB for 105 < seq <= 110 in increasing order. Stream one JSON message per delivery.
3. Queue 111 and 112 if they arrive during replay.
4. Drain them synchronously, discard duplicates and switch to direct delivery of 113 onwards. A sequence gap closes the socket so the client can resume.
5. Ping each connection every 20 seconds. The browser also watches for a silent feed and retries with increasing delay and jitter. It retains the last score when offline.

The server serializes a live event once and sends the same JSON to connected sockets. A slow consumer with excessive queued data is disconnected and can resume from its last applied seq. The REST route remains available for independent history queries.

## Predictions and chat

~~~mermaid
flowchart TD
    Fan[Signed-in fan] --> Pick[Validate next over]
    Pick --> Picks[(Predictions)]
    Saved[Stored delivery] --> End{Over or innings end?}
    End -->|Yes| Score[Score pending picks]
    Score --> Picks
    Picks --> Rank[Aggregate points]
    Rank --> WS[Community events]
    Fan --> Limit[Rolling chat limit]
    Limit --> Filter[Rules and configured LLM]
    Filter -->|Approved| Chat[(Chat messages)]
    Chat --> WS
~~~

The server selects the next unstarted over. One-based over numbers follow the batting innings. During the last over of innings one the first over of innings two opens. During the final scheduled over of innings two the first over of the next demo round opens. roundId separates repeated demo cycles. Each pick is bound to a match, round, innings, over and user through a compound unique index. Server validation uses the committed match state and waits for any active delivery write.

Points reflect all runs, including extras. As a design choice, an innings ending mid-over settles that partial over using the actual runs. A prediction for an over that never begins is void and excluded from the leaderboard. Only pending records can change during settlement. On restart the server reconciles pending predictions with stored deliveries. Aggregating scored records avoids duplicate increments. Ranks accumulate across demo rounds for the same match ID.

The app opts into community events using events=1. Each approved chat is persisted before publication. Clients merge by message ID, fetch recent chat and standings on reconnect, and reload their private prediction history after scoring. Public chat events exclude email, password, token and user ID. The latest five attempt timestamps are retained on the account document. An atomic conditional MongoDB update reserves a slot before invoking moderation. That policy limits the single demo match per account across tabs. Provider timeouts and unexpected responses block publication. The small local rules filter is a development fallback when no provider is configured.

## AI, match data and delayed updates

~~~mermaid
flowchart TD
    Ball[Committed delivery] --> Live[Broadcast with local line]
    Ball --> Write[Compose commentary]
    Write --> Check{Allowed phrases?}
    Check -->|Yes| Update[Store wording by seq]
    Check -->|No| Keep[Keep local line]
    Update --> Notify[Notify opted-in clients]
    Ask[Question] --> Topic[Classify topic]
    Topic --> Guard{Supported by data?}
    Guard -->|No| Refuse[Refuse]
    Guard -->|Yes| Stats[Calculate answer]
    Saved[(Saved balls)] --> Stats
    Saved --> Facts[Innings facts]
    Facts --> Review[Select three verified facts]
    Review --> History[History view]
~~~

- **Commentary** starts with a local line on the same insert as the scoring event. A subscriber schedules a promise separately from fan-out. The model composes an opening and ending from a safe vocabulary specific to the outcome. The validator accepts only recognized phrases, normalizes their order and supplies the known opening when necessary. Actual delivery names replace placeholders on the server. At most nine normalized templates are held in each process and simultaneous requests for an outcome share one promise. Repetition is the trade-off for predictable quota use. A failed outcome waits a minute before another attempt. The commentary fields can change. Scoring fields remain immutable.
- **Delivery order** is determined exclusively by ball seq. Default sockets get only ball messages. A client with events=1 may also get a commentary update for an existing seq. The hub delays updates to queued balls until replay is drained. A missed annotation can be read again through the balls API. Pending model work is best effort. If the process stops mid-request the stored local line remains valid.
- **Grounding** captures roundId and seq before inference. The API reads MongoDB to that cutoff and replays the same scoring function used by the simulator. A bounded question vocabulary rejects unknown entities and unsupported subjects. The model supplies a topic label. Each process shares in-flight classification requests for identical normalized questions and holds up to 128 recognized labels. Each request still runs the question guards and recalculates statistics from its own snapshot. Only validated topics can invoke a stat calculation. The server renders numbers from the replay. Unsupported data produces a refusal. The latest result in the UI is a snapshot, so the displayed score can change while an answer is in flight.
- **Reviews** use the innings-end sequence to compute candidate facts. The model selects three unique valid indices. If the same innings number has the same available fact categories again, the process reuses those indices with fresh facts and reports llm-template. This trades some editorial variety for fewer requests. A failed selection uses the first three available facts and pauses new background review requests for 30 minutes. Cached templates remain available. The in-memory caches clear on restart and do not reserve a guaranteed quota for chat. InningsReview has a unique matchId, roundId and innings key. Old rounds without a review can be reconstructed locally from balls. The latest history response is shared per sequence and invalidated on a leaderboard or review event. Prediction winners come from summing scored picks per user per round after the scorer flushes. Every fan at the maximum shares the win. History exposes their display names and points.
- **Provider failures** have a six-second request timeout and a temporary cooldown. A provider quota response triggers at least a minute of backoff. Scores, local commentary, supported stat answers and deterministic highlights still work. Configured chat moderation fails closed. An entirely unconfigured model uses the development rules. This fallback alone does not meet the AI requirements.

The optional Groq backup routes requests to GPT-OSS 120B only after a 429 from GPT-OSS 20B or during that rate-limit cooldown. Both attempts share one six-second deadline. Each model has a separate in-memory cooldown of at least 60 seconds on 429, honoring longer Retry-After values in seconds. The next request after the primary cooldown tries 20B again. Model refusal, failed validation and authentication errors do not trigger a second model. The history API reports the route of the last provider attempt when this option is enabled. Shared organization limits may still affect both models.

## Scaling and limits

One process owns the match. Additional instances would require one authoritative writer, shared event distribution and shared rate limits. Redis Pub/Sub could handle fan-out while the MongoDB log still handles missed events. With very large audiences, measure socket memory, outgoing bandwidth, event-loop lag and reconnect bursts before deciding where to scale. At 100,000 fans, socket memory and outbound traffic on a single node are likely early constraints. A burst of replay requests can saturate MongoDB. Test these hypotheses with per-node open connection counts, queue depths, egress, tail latency and reconnect rates. Add connection gateways behind a WebSocket-capable load balancer, keep one writer, use Redis for live distribution, cap slow sockets and recover from the durable journal. Cache summaries and leaderboards separately. Enforce shared model quotas and configure trusted proxy settings for the actual platform. Monitor database storage because the delivery log grows continuously.

## Local verification

The test suite covers auth, roles, overs, free hits, chase and result handling, persistence, 10,000 scoring transitions, invalid WS upgrades, reconnect and 50 clients. A controlled test pauses database replay mid-stream so that two new deliveries arrive during it. The separate test:live command exercises the actual simulator at normal speed. The AI suite also holds a model response open during a delivery, verifies stored commentary and exercises refusals, tie scoring, legacy rounds and invalid highlights. Run npm run ai:check separately with the intended provider. Local results do not establish hosted latency. Repeat the 50-client test against the final deployment before submission.

## Offline scorecard, voice and alerts

The Vite build generates a content-versioned service worker. It stores the public shell, hashed scripts, CSS, bundled fonts, icons and manifest. API requests bypass that cache. The match hook writes only round number, first sequence, outcomes and timestamps for the current round to localStorage. A cold offline reload replays those public inputs with the shared score engine. Incomplete or corrupt records are discarded. Login state, chat messages, questions and predictions are excluded. Clearing site data removes this local copy. A warm reconnect resumes at the live cursor. On a full reload the browser fetches the current round again.

The microphone control starts recognition only after a click. A final transcript populates the normal input for review. Submission uses the existing guarded ask endpoint. Browser speech support and permission are required. The application never uploads a microphone recording to the match server.

WicketAlert stores a unique user ID, endpoint and browser notification keys. The browser opts in through the Push API. Authenticated subscription writes validate a fixed list of HTTPS push destinations. The server sends no other user's details in the wicket payload. One browser is supported per account. The VAPID private key is held only in server settings.

Saved wickets enter a separate background queue after commit. Up to eight endpoints are processed at a time and the queue accepts at most four pending wicket jobs. A provider response of 404 or 410 removes the expired endpoint. Notices expire after 45 seconds. The score stream never waits for delivery. Under overload, after a crash or on a transient provider error a notification can be missed. The MongoDB delivery journal remains the source of truth.

For a hosted latency check, the test estimates clock skew from the shortest of four round trips using the X-Match-Time response header on /api/health. The response body still matches the required contract. This estimates one-way delay and depends on network symmetry. Use the same server for the health API and socket stream.

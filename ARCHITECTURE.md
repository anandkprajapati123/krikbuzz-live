# Day 3 architecture

~~~mermaid
flowchart TD
    Page[React client] --> API[Express API]
    Page -->|Reconnect with since| Hub[WebSocket hub]
    Hub -->|Missed and live balls| Page
    Hub -->|Ordered cursor| Store
    Tick -->|Confirmed insert| Hub
    API --> Auth[JWT and role check]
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
- Each delivery stores matchId, seq, roundId, innings, over, ball, batter, bowler, outcome, total runs off the delivery, extras, legality, wicket flag and timestamp. In this simulation batter runs equal runs minus extras.
- A unique index on (matchId, seq) prevents duplicate sequence numbers. The (matchId, roundId, seq) index keeps startup reads scoped to a single round. The REST history streams every matching event in order with response backpressure.
- The simulator is the single writer. An in-flight write is shared if the timer and admin button overlap. The next score is computed on a copy and published in memory after the insert succeeds. On restart it replays the latest round from MongoDB. A fresh round increments roundId and continues the previous seq.
- This approach avoids two separate writes for each score and ball. It assumes a stable scoring model. Preserve rules or version them before changing the roster or match format on a database with existing rounds.

## Scope and trade-offs

Two fictional teams play five overs per innings. Wides and no-balls add one extra without consuming a legal ball. The only wicket is bowled. No-ball protection carries through a wide until the next legal delivery. Byes, runs off a no-ball, run-outs and other dismissal variants are outside this simulator. The result is visible until the next tick.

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

## Scaling and limits

One process owns the match. Additional instances would require one authoritative writer, shared event distribution and shared rate limits. Redis Pub/Sub could handle fan-out while the MongoDB log still handles missed events. With very large audiences, measure socket memory, outgoing bandwidth, event-loop lag and reconnect bursts before deciding where to scale. Monitor database storage because the append-only delivery log grows continuously.

## Local verification

The test suite covers auth, roles, overs, free hits, chase and result handling, persistence, 10,000 scoring transitions, invalid WS upgrades, reconnect and 50 clients. A controlled test pauses database replay mid-stream so that two new deliveries arrive during it. The separate test:live command exercises the actual simulator at normal speed. Local results do not establish hosted latency. Repeat the 50-client test against the final deployment before submission.

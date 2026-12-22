# Day 1 architecture

~~~mermaid
flowchart TD
    Page[Browser preview] --> API[Express API]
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

The preview reads the score each second and fetches recent deliveries when seq changes. It is a debugging aid. It cannot demonstrate the one-second WebSocket delivery requirement. The simulator interval is a target under normal operating conditions, not a guarantee during server or database failure.

## Day 2 handoff

Implement /ws?matchId=demo&since=<seq> on the same HTTP server. Register a buffer before reading the upper replay boundary. Replay stored events through that boundary, drain newer buffered events in order, deduplicate by seq, then switch to live delivery. Test disconnects during replay and measure every delivery across 50 clients on the deployed service. Build React views around the verified API. Keep AI, chat and prediction work off the critical score update path.

import { Dictate } from './Extras.jsx';
import React, { useEffect, useState } from 'react';
import { Sparkles, ArrowUp, ArrowRight, Trophy, Medal, ChevronDown, History } from 'lucide-react';
import { api } from './useMatch.js';
import { Crest } from './Brand.jsx';
import './insights.css';

export function useHistory(match, version) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  const round = match?.roundId,
    innings = match?.innings,
    status = match?.status;
  useEffect(() => {
    if (!round) return;
    const controller = new AbortController();
    setError(false);
    api('matches/demo/history', {
      signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
    })
      .then((result) => {
        if (!controller.signal.aborted) setData(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [round, innings, status, version, reload]);
  return { data, error, retry: () => setReload((n) => n + 1) };
}

export function Ask({ offline, ai, match }) {
  const [text, setText] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceNote, setVoiceNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const suggestions = [
    ['Top scorer', 'Who is the top scorer?'],
    ['Last ball', 'What happened on the last ball?'],
    match.innings === 2 && !match.result
      ? ['Chase', 'How many runs do Mumbai need?']
      : ['Run rate', 'What is the current run rate?'],
  ];
  async function ask(question) {
    if (!question || busy || offline || listening) return;
    setVoiceNote('');
    setBusy(true);
    setText(question);
    setResult(null);
    try {
      const response = await fetch('/api/matches/demo/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
        signal: AbortSignal.timeout(10500),
      });
      const payload = await response.json();
      if (!response.ok) setResult({ error: payload.error || 'Try again in a moment.' });
      else {
        setResult({
          question,
          answer: payload.answer,
          source: response.headers.get('X-Answer-Source'),
          seq: response.headers.get('X-Match-Seq'),
          round: response.headers.get('X-Match-Round'),
        });
        setText('');
      }
    } catch {
      setResult({ error: 'Could not reach the match. Try again.' });
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel ask">
      <div className="panel-title">
        <h2>
          <Sparkles /> Ask the match
        </h2>
        {ai && (
          <small>{ai.mode === 'llm' && ai.last === 'connected' ? ai.provider : 'Match data'}</small>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(text.trim());
        }}
      >
        <input
          maxLength={240}
          value={text}
          placeholder="Ask about this round…"
          aria-label="Ask about this round"
          readOnly={busy || listening}
          onChange={(e) => {
            setText(e.target.value);
            setVoiceNote('');
          }}
        />
        <Dictate
          busy={busy}
          offline={offline}
          active={listening}
          setActive={setListening}
          onText={setText}
          onNote={setVoiceNote}
        />
        <button disabled={busy || listening || offline || !text.trim()} aria-label="Ask question">
          <ArrowUp size={20} />
        </button>
      </form>
      {voiceNote && (
        <small className="voice-note" aria-live="polite">
          {voiceNote}
        </small>
      )}
      <div className="suggestions">
        {suggestions.map(([label, q]) => (
          <button key={label} disabled={offline || busy || listening} onClick={() => ask(q)}>
            {label}
          </button>
        ))}
      </div>
      <div role="status">
        {busy && <small>Checking the recorded deliveries…</small>}
        {result?.error && <p className="ask-error">{result.error}</p>}
        {result?.answer && (
          <div className="answer">
            <small>{result.question}</small>
            <p>{result.answer}</p>
            <small>
              Round {result.round} · #{result.seq} ·{' '}
              {result.source === 'llm'
                ? 'AI + match data'
                : result.source === 'refused'
                  ? 'Outside match data'
                  : 'Local stats'}
            </small>
          </div>
        )}
      </div>
    </section>
  );
}
function winnersText(winners, compact = false) {
  if (!winners.length) return 'No scored predictions';
  const names = winners
    .slice(0, compact ? 2 : undefined)
    .map((w) => w.name)
    .join(', ');
  const more = compact && winners.length > 2 ? ' +' + (winners.length - 2) : '';
  return names + more + ' · ' + winners[0].points + ' pts' + (winners.length > 1 ? ' each' : '');
}
export function LastResult({ round, open }) {
  if (!round) return null;
  return (
    <section className="panel last-result" aria-label="Latest result">
      <Trophy size={19} aria-hidden="true" />
      <div aria-live="polite">
        <strong>
          Round {round.roundId} · {round.result}
        </strong>
        <span>Predictions · {winnersText(round.winners, true)}</span>
      </div>
      <button className="link" onClick={open}>
        History <ArrowRight />
      </button>
    </section>
  );
}
function Highlights({ innings, index }) {
  return (
    <div className="review">
      <div className="review-title">
        <Crest index={index} />
        <div>
          <b>{innings.team}</b>
          <small>
            {innings.source === 'llm'
              ? 'AI highlights'
              : innings.source === 'llm-template'
                ? 'AI template · match facts'
                : 'Innings highlights'}
          </small>
        </div>
        <div>
          <b>{innings.score}</b>
          <small>{innings.overs} ov</small>
        </div>
      </div>
      <ol>
        {innings.highlights.map((h, i) => (
          <li key={i}>{h}</li>
        ))}
      </ol>
    </div>
  );
}
function Round({ round, expanded }) {
  const [open, setOpen] = useState(expanded);
  return (
    <article className="panel round-card">
      <button className="round-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>
          <small>ROUND {round.roundId} · FINAL</small>
          <b>{round.result}</b>
        </span>
        <ChevronDown aria-hidden="true" />
      </button>
      <div className="champion">
        <Medal size={19} aria-hidden="true" />
        <span>
          <b>
            {round.winners.length > 1
              ? 'Joint prediction winners'
              : round.winners.length
                ? 'Prediction winner'
                : 'Predictions'}
          </b>{' '}
          · {winnersText(round.winners)}
        </span>
      </div>
      {open && (
        <div className="review-grid">
          {round.innings.map((inn, i) => (
            <Highlights key={inn.team} innings={inn} index={i} />
          ))}
        </div>
      )}
    </article>
  );
}
export function Results({ history }) {
  const { data, error, retry } = history;
  return (
    <section className="history">
      <div className="history-title">
        <h2>
          <History /> Match history
        </h2>
        <small>Last 6 rounds</small>
      </div>
      {error && (
        <div className="notice" role="alert">
          Could not refresh results. <button onClick={retry}>Retry</button>
        </div>
      )}
      {!error && !data && (
        <p className="panel empty" role="status">
          Loading results…
        </p>
      )}
      {data?.current && (
        <div className="panel">
          <h2 className="current-review">Round {data.current.roundId} · First innings</h2>
          <Highlights innings={data.current.innings[0]} index={0} />
        </div>
      )}
      {data && !data.rounds.length && (
        <p className="panel empty">
          The first match is still live. Team and prediction winners will appear here at the end of
          the round.
        </p>
      )}
      {data?.rounds.map((r, i) => (
        <Round round={r} key={r.roundId} expanded={i === 0} />
      ))}
      <small>
        Prediction winners have the most points in a single round. Tied fans share the win. The Fan
        zone leaderboard combines all rounds.
      </small>
    </section>
  );
}

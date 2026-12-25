import React, { useEffect, useRef, useState } from 'react';
import { Check, Crosshair, History, MessageCircle, Send, Trophy, ArrowRight } from 'lucide-react';
import { api } from './useMatch.js';
import { buckets } from '../../backend/src/services/predictionRules.js';

const base = 'matches/demo/';
const slotKey = (p) => [p.roundId, p.innings, p.over].join('-');
const team = (p) => (p.innings === 1 ? 'Delhi' : 'Mumbai');
function merge(items, newItems) {
  const map = new Map([...items, ...newItems].map((m) => [m.id, m]));
  return [...map.values()]
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id))
    .slice(-50);
}

export function useCommunity(session) {
  const [messages, setMessages] = useState([]);
  const [mode, setMode] = useState('');
  const [board, setBoard] = useState([]);
  const [mine, setMine] = useState([]);
  const [revision, refresh] = useState(0);
  const [personal, refreshMine] = useState(0);
  const [problem, setProblem] = useState('');
  const boardVersion = useRef(0);
  const userId = session?.user.id;
  const reload = () => refresh((n) => n + 1);
  function onEvent(e) {
    if (e.type === 'connected') reload();
    if (e.type === 'chat') setMessages((rows) => merge(rows, [e.message]));
    if (e.type === 'leaderboard') {
      boardVersion.current++;
      setBoard(e.leaderboard);
      refreshMine((n) => n + 1);
    }
  }

  useEffect(() => {
    let stale = false;
    const version = boardVersion.current;
    setProblem('');
    Promise.all([api(base + 'chat'), api(base + 'leaderboard')])
      .then(([history, table]) => {
        if (stale) return;
        setMode(history.moderation);
        setMessages((before) => merge(before, history.messages));
        if (boardVersion.current === version) setBoard(table.leaderboard);
      })
      .catch(() => {
        if (!stale) setProblem('Could not load fan activity.');
      });
    return () => {
      stale = true;
    };
  }, [revision]);
  useEffect(() => {
    let stale = false;
    if (!userId) {
      setMine([]);
      return;
    }
    api(base + 'predictions', { userId })
      .then((data) => {
        if (!stale) setMine(data.predictions);
      })
      .catch(() => {
        if (!stale) setProblem('Could not load your predictions.');
      });
    return () => {
      stale = true;
    };
  }, [userId, revision, personal]);
  async function predict(target, bucket) {
    try {
      const data = await api(base + 'predictions', { userId, body: { ...target, bucket } });
      setMine((rows) => [
        data.prediction,
        ...rows.filter((row) => slotKey(row) !== slotKey(target)),
      ]);
    } finally {
      refreshMine((n) => n + 1);
    }
  }
  async function send(text) {
    const { message } = await api(base + 'chat', { userId, body: { text } });
    setMessages((before) => merge(before, [message]));
  }
  return {
    messages,
    mode,
    board,
    mine: mine.filter((row) => row.userId === session?.user.id),
    problem,
    reload,
    onEvent,
    predict,
    send,
    session,
  };
}

export function Predict({ match, fan, signIn, goChat, offline }) {
  const target = match.nextPrediction;
  const key = slotKey(target);
  const [pick, setPick] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const selected = pick?.key === key ? pick.value : null;
  const saved = fan.mine.find((p) => slotKey(p) === key);
  const waiting = fan.mine.find((p) => p.status === 'pending' && slotKey(p) !== key);
  const latest = fan.mine.find((p) => p.status === 'scored');
  async function lock() {
    if (!fan.session) return signIn();
    if (!selected) return;
    setError('');
    setBusy(true);
    try {
      await fan.predict(target, selected);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel predict">
      <div className="panel-title">
        <h2>
          <Crosshair />
          Predict the over
        </h2>
        {goChat && (
          <button className="link" onClick={goChat}>
            Fan chat <ArrowRight />
          </button>
        )}
      </div>
      <div className="pick-body">
        <p>
          <b>
            {team(target)} · Over {target.over}
          </b>{' '}
          <span>Round {target.roundId}</span>
        </p>
        <div className="choices" role="group" aria-label="Predicted runs">
          {buckets.map((value) => (
            <button
              key={value}
              disabled={busy || !!saved || offline}
              aria-pressed={(saved?.bucket ?? selected) === value}
              onClick={() => {
                setPick({ key, value });
                setError('');
              }}
            >
              <strong>{value.replace('-', '–')}</strong> runs
            </button>
          ))}
        </div>
        {saved ? (
          <div role="status" className="locked">
            <Check size={18} />
            Prediction saved · {saved.bucket} runs
          </div>
        ) : (
          <button
            className="primary lock"
            onClick={lock}
            disabled={offline || busy || (fan.session && !selected)}
          >
            {busy ? 'Saving…' : fan.session ? 'Lock prediction' : 'Sign in to predict'}
          </button>
        )}
        {error && (
          <p className="fan-error" role="alert">
            {error}
          </p>
        )}
        <small>10 pts for the right range · 3 for an adjacent range</small>
        {waiting && (
          <div className="result-note">
            {team(waiting)} over {waiting.over} · Your pick {waiting.bucket} · In play
          </div>
        )}
        {latest && (
          <div className="result-note" role="status">
            Last result · {team(latest)} over {latest.over} · {latest.actualRuns} runs{' '}
            <b>+{latest.points} pts</b>
          </div>
        )}
      </div>
    </section>
  );
}

export function Board({ fan }) {
  return (
    <section className="panel ranking">
      <div className="panel-title">
        <h2>
          <Trophy />
          Leaderboard
        </h2>
        <small>All rounds</small>
      </div>
      {fan.board.length === 0 ? (
        <p className="fan-empty">The first scored prediction will appear here.</p>
      ) : (
        <ol>
          {fan.board.map((row) => (
            <li className={row.userId === fan.session?.user.id ? 'is-me' : ''} key={row.userId}>
              <span className="place">{row.rank}</span>
              <div>
                <b>
                  {row.name}
                  {row.userId === fan.session?.user.id ? ' (you)' : ''}
                </b>
                <small>
                  {row.correct} exact · {row.played} played
                </small>
              </div>
              <strong>{row.points} pts</strong>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function MyPicks({ fan, signIn }) {
  return (
    <section className="panel past">
      <div className="panel-title">
        <h2>
          <History />
          Your predictions
        </h2>
      </div>
      {!fan.session ? (
        <button className="link alternate" onClick={signIn}>
          Sign in to see your predictions
        </button>
      ) : !fan.mine.length ? (
        <p className="fan-empty">Pick a runs range before the next over starts.</p>
      ) : (
        <ol>
          {fan.mine.map((p) => (
            <li key={p._id}>
              <div>
                <b>
                  {team(p)} · Over {p.over}
                </b>
                <small>
                  Round {p.roundId} · Your pick {p.bucket}
                </small>
              </div>
              <div>
                {p.status === 'scored' ? (
                  <>
                    <b>+{p.points} pts</b>
                    <small>{p.actualRuns} runs</small>
                  </>
                ) : p.status === 'void' ? (
                  'Over not played'
                ) : (
                  'Pending'
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

export function Chat({ fan, offline, signIn }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const log = useRef(null);
  const follow = useRef(true);
  useEffect(() => {
    if (follow.current && log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [fan.messages]);
  async function submit(e) {
    e.preventDefault();
    if (!text.trim() || busy || offline) return;
    setError('');
    setBusy(true);
    try {
      follow.current = true;
      await fan.send(text.trim());
      setText('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="panel chatbox">
      <div className="panel-title">
        <h2>
          <MessageCircle />
          Fan chat
        </h2>
        <small>
          {fan.mode === 'llm'
            ? 'AI moderation'
            : fan.mode === 'rules'
              ? 'Local filter'
              : fan.mode === 'unavailable'
                ? 'Unavailable'
                : 'Connecting…'}
        </small>
      </div>
      <div
        ref={log}
        className="messages"
        role="log"
        tabIndex={0}
        aria-label="Recent chat"
        onScroll={(e) => {
          const n = e.currentTarget;
          follow.current = n.scrollHeight - n.scrollTop - n.clientHeight < 35;
        }}
      >
        {!fan.messages.length && (
          <div className="no-messages">
            <MessageCircle size={32} />
            <b>Start the conversation</b>
            <small>Share your take on the match.</small>
          </div>
        )}
        {fan.messages.map((m) => (
          <div key={m.id} className="chat-message">
            <span aria-hidden="true">{Array.from(m.name)[0].toUpperCase()}</span>
            <div>
              <b>{m.name}</b>{' '}
              <time dateTime={m.createdAt}>
                {new Date(m.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </time>
              <p>{m.text}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="compose">
        {fan.session ? (
          <form onSubmit={submit}>
            <input
              aria-label="Chat message"
              placeholder="Write a message…"
              maxLength={280}
              value={text}
              onChange={(e) => setText(e.target.value)}
              readOnly={busy}
            />
            <button
              type="submit"
              aria-label="Send message"
              className="primary"
              disabled={!text.trim() || busy || offline}
            >
              <Send size={18} />
            </button>
          </form>
        ) : (
          <button className="primary" onClick={signIn}>
            Sign in to chat
          </button>
        )}
        {error && (
          <div role="alert" className="fan-error">
            {error}
          </div>
        )}
        <small>5 messages per 10 seconds · {text.length}/280</small>
      </div>
    </section>
  );
}

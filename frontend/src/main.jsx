import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { UserRound, X, ArrowRight, RefreshCw, Volume2, VolumeX, WifiOff } from 'lucide-react';
import '@fontsource/barlow-condensed/latin-700.css';
import './style.css';
import { useSession } from './useSession.js';
import { Logo } from './Brand.jsx';
import { useMatch, api } from './useMatch.js';
import { Hero, Current, Graph, Info, Feed, Scorecard } from './Match.jsx';

import { useCommunity, Predict, Board, MyPicks, Chat } from './Community.jsx';
import './community.css';

import { Ask, Results, LastResult, useHistory } from './Insights.jsx';

import { registerOffline } from './offline.js';
import { WicketAlerts, Install } from './Extras.jsx';

registerOffline();
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  window.krikbuzzInstall = event;
});
window.addEventListener('appinstalled', () => {
  window.krikbuzzInstall = null;
});

const tabs = ['Overview', 'Scorecard', 'Ball by ball', 'Fan zone', 'History'];

function Account({ dialog, session, setSession, offline, checking }) {
  const [signup, setSignup] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  function close() {
    dialog.current.close();
    dialog.current.querySelector('form')?.reset();
    setNote('');
    setSignup(false);
  }
  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setNote('');
    try {
      const data = await api('auth/browser/' + (signup ? 'signup' : 'login'), { body });
      setSession(data);
      close();
    } catch (error) {
      setNote(error.message);
    } finally {
      setBusy(false);
    }
  }
  async function signOut() {
    setBusy(true);
    setNote('');
    try {
      await api('auth/browser/logout', { body: {}, signal: AbortSignal.timeout(12000) });
      setSession(null);
      close();
    } catch {
      setNote('Could not sign out. Reconnect and try again.');
    } finally {
      setBusy(false);
    }
  }
  async function simulate() {
    setBusy(true);
    try {
      const ball = await api('matches/demo/simulate', { body: {}, userId: session.user.id });
      setNote('Added delivery #' + ball.seq);
    } catch (error) {
      setNote(error.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button
        className="account"
        disabled={checking || (offline && !session)}
        onClick={() => dialog.current.showModal()}
      >
        <UserRound size={16} />
        <span>{checking ? 'Checking…' : session ? session.user.name : 'Sign in'}</span>
      </button>
      <dialog ref={dialog} onCancel={close} aria-labelledby="account-heading">
        <button className="icon close" aria-label="Close" onClick={close}>
          <X />
        </button>
        <h2 id="account-heading">
          {session ? session.user.name : signup ? 'Create your account' : 'Sign in'}
        </h2>
        {session ? (
          <>
            <p>
              {session.user.email} · {session.user.role}
            </p>
            {session.user.role === 'admin' && (
              <button className="primary" disabled={busy} onClick={simulate}>
                Simulate one ball
              </button>
            )}
            <button className="secondary" disabled={busy || offline} onClick={signOut}>
              {offline ? 'Reconnect to sign out' : 'Sign out'}
            </button>
          </>
        ) : (
          <form onSubmit={submit}>
            {signup && (
              <label>
                Name
                <input name="name" maxLength={60} autoComplete="name" required />
              </label>
            )}
            <label>
              Email
              <input name="email" type="email" autoComplete="email" required />
            </label>
            <label>
              Password
              <input
                name="password"
                type="password"
                autoComplete={signup ? 'new-password' : 'current-password'}
                minLength={8}
                placeholder="8+ characters"
                required
              />
            </label>
            <button className="primary" disabled={busy}>
              {busy ? 'Please wait…' : signup ? 'Sign up' : 'Sign in'} <ArrowRight size={17} />
            </button>
            <button
              type="button"
              disabled={busy}
              className="link alternate"
              onClick={() => {
                setSignup(!signup);
                setNote('');
              }}
            >
              {signup ? 'Have an account? Sign in' : 'New to Krikbuzz? Sign up'}
            </button>
          </form>
        )}
        <div role="alert">{note}</div>
      </dialog>
    </>
  );
}

function Sound({ match }) {
  const audio = useRef(null);
  const [enabled, setEnabled] = useState(false);
  const prior = useRef(null);
  function play(high) {
    const context = audio.current;
    if (!context || context.state !== 'running') return;
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.frequency.value = high ? 690 : 350;
    gain.gain.setValueAtTime(0.065, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.26);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start();
    oscillator.stop(context.currentTime + 0.27);
  }
  const last = match?.balls.at(-1);
  useEffect(() => {
    if (enabled && last && last.seq === prior.current + 1 && (last.isWicket || last.runs >= 4))
      play(!last.isWicket);
    prior.current = last?.seq;
  }, [last, enabled]);
  if (!window.AudioContext) return null;
  return (
    <button
      className="icon"
      title="Boundary and wicket sounds"
      aria-label="Boundary and wicket sounds"
      aria-pressed={enabled}
      onClick={async () => {
        if (!enabled) {
          audio.current ??= new AudioContext();
          await audio.current.resume();
          play(true);
        }
        setEnabled(!enabled);
      }}
    >
      {enabled ? <Volume2 /> : <VolumeX />}
    </button>
  );
}

function App() {
  const dialog = useRef(null);
  const { session, setSession, checking } = useSession();
  const fan = useCommunity(session);
  const signIn = () => !checking && dialog.current.showModal();
  const [version, refresh] = useState(0);
  const { match, connection, retry } = useMatch((event) => {
    fan.onEvent(event);
    if (['review', 'connected', 'leaderboard'].includes(event.type)) refresh((n) => n + 1);
  });
  const history = useHistory(match, version);
  const [tab, setTab] = useState(tabs[0]);
  function navigate(name) {
    setTab(name);
    window.scrollTo(0, 0);
  }
  const offline = ['Offline', 'Reconnecting'].includes(connection);
  const wasSaved = offline && match;
  const last = match?.balls.at(-1);
  const savedAt = last ? new Date(last.timestamp) : null;
  return (
    <>
      <header>
        <div className="frame header-row">
          <Logo />
          <nav aria-label="Match views">
            {tabs.map((name) => (
              <button
                key={name}
                disabled={!!wasSaved && name !== tabs[1]}
                aria-current={name === (wasSaved ? tabs[1] : tab) ? 'page' : undefined}
                onClick={() => navigate(name)}
              >
                {name}
              </button>
            ))}
          </nav>
          <div className="actions">
            <WicketAlerts userId={session?.user.id} signIn={signIn} offline={offline} />
            <Sound match={match} />
            <Account checking={checking} offline={offline} dialog={dialog} session={session} setSession={setSession} />
          </div>
        </div>
      </header>
      <main className="frame">
        {offline && (
          <div className="notice saved-note" role="status">
            <WifiOff size={18} />
            {match ? (
              <span>
                Offline scorecard{' '}
                {savedAt && (
                  <>
                    · Saved{' '}
                    <time dateTime={savedAt.toISOString()}>
                      {savedAt.toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </time>{' '}
                    · #{last.seq}
                  </>
                )}
              </span>
            ) : (
              'Match unavailable. Reconnecting…'
            )}
            <button onClick={retry}>
              <RefreshCw size={15} /> Retry
            </button>
          </div>
        )}
        {!match ? (
          <section className="loading" role="status">
            Connecting to the match…
          </section>
        ) : (
          <>
            <h1 className="sr">Krikbuzz Live cricket match centre</h1>
            <Hero match={match} connection={connection} />
            {wasSaved ? (
              <div className="col scorecard-offline">
                <Scorecard match={match} />
              </div>
            ) : (
              <>
                {fan.problem && (
                  <div className="notice">
                    {fan.problem}
                    <button onClick={fan.reload}>Retry</button>
                  </div>
                )}
                {tab !== tabs[4] && (
                  <LastResult round={history.data?.rounds[0]} open={() => navigate(tabs[4])} />
                )}
                {tab === tabs[4] ? (
                  <Results history={history} />
                ) : tab === tabs[3] ? (
                  <div className="grid fan-grid">
                    <div className="col">
                      <Chat key={session?.user.id} fan={fan} signIn={signIn} offline={offline} />
                      <MyPicks fan={fan} signIn={signIn} />
                    </div>
                    <aside className="col">
                      <Predict match={match} fan={fan} signIn={signIn} offline={offline} />
                      <Board fan={fan} />
                    </aside>
                  </div>
                ) : (
                  <div className="grid match-grid">
                    <div className="col">
                      {tab === tabs[0] && <Current match={match} navigate={navigate} />}
                      {tab === tabs[0] && (
                        <Predict
                          match={match}
                          fan={fan}
                          signIn={signIn}
                          offline={offline}
                          goChat={() => navigate(tabs[3])}
                        />
                      )}
                      {tab === tabs[1] ? (
                        <Scorecard match={match} />
                      ) : (
                        <Feed
                          key={tab + match.roundId}
                          full={tab === tabs[2]}
                          match={match}
                          navigate={navigate}
                        />
                      )}
                    </div>
                    <aside className="col">
                      <Ask offline={offline} ai={history.data?.ai} match={match} />
                      <Graph match={match} />
                      {tab === tabs[0] && <Board fan={fan} />}
                      <Info match={match} />
                    </aside>
                  </div>
                )}
              </>
            )}
            <footer>
              <Install />
              Simulated cricket · Five overs per innings · Match play restarts automatically
            </footer>
          </>
        )}
      </main>
    </>
  );
}
createRoot(document.getElementById('root')).render(<App />);

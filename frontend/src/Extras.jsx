import React, { useRef, useState, useEffect } from 'react';
import { Bell, BellRing, Mic, Square, X, Download } from 'lucide-react';
import { api } from './useMatch.js';
import './extras.css';

export function Dictate({ offline, busy, onText, active, setActive, onNote }) {
  const current = useRef(null);
  function cancel() {
    const previous = current.current;
    current.current = null;
    previous?.abort();
  }
  useEffect(() => {
    if (offline) {
      cancel();
      setActive(false);
      onNote('');
    }
    return cancel;
  }, [offline]);
  function toggle() {
    if (current.current) {
      cancel();
      setActive(false);
      onNote('');
      return;
    }
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition;
    if (!Recognition || !window.isSecureContext) {
      onNote('Voice input is unavailable here. Type your question instead.');
      return;
    }
    try {
      const recognizer = new Recognition();
      current.current = recognizer;
      recognizer.lang = 'en-IN';
      recognizer.continuous = false;
      recognizer.interimResults = false;
      let heard = false;
      onNote('Listening in English… Tap stop to cancel.');
      setActive(true);
      recognizer.onresult = (event) => {
        if (current.current !== recognizer) return;
        const value = event.results?.[0]?.[0]?.transcript?.trim();
        if (value) {
          heard = true;
          onText(value.slice(0, 240));
          onNote('Check your question, then tap the arrow to send.');
        }
      };
      recognizer.onerror = (event) => {
        if (current.current !== recognizer) return;
        current.current = null;
        setActive(false);
        onNote(
          event.error === 'not-allowed'
            ? 'Microphone permission denied. You can still type.'
            : 'Voice input failed. Please retry or type.'
        );
      };
      recognizer.onend = () => {
        if (current.current !== recognizer) return;
        current.current = null;
        setActive(false);
        if (!heard) onNote('No speech detected. Try again or type.');
      };
      recognizer.start();
    } catch {
      current.current = null;
      setActive(false);
      onNote('Microphone unavailable. You can still type.');
    }
  }
  return (
    <button
      type="button"
      className="dictate"
      aria-label={active ? 'Stop listening' : 'Ask by voice'}
      aria-pressed={active}
      title={active ? 'Stop listening' : 'Dictate a question in English'}
      disabled={busy || offline}
      onClick={toggle}
    >
      {active ? <Square size={16} /> : <Mic size={18} />}
    </button>
  );
}

export function Install() {
  const [prompt, show] = useState(window.krikbuzzInstall);
  useEffect(() => {
    const ready = () => show(window.krikbuzzInstall);
    const hide = () => show(null);
    window.addEventListener('beforeinstallprompt', ready);
    window.addEventListener('appinstalled', hide);
    return () => {
      window.removeEventListener('beforeinstallprompt', ready);
      window.removeEventListener('appinstalled', hide);
    };
  }, []);
  if (!prompt) return null;
  return (
    <button
      className="link install"
      onClick={async () => {
        show(null);
        window.krikbuzzInstall = null;
        try {
          await prompt.prompt();
        } catch {
          /* Use the browser install menu if unavailable. */
        }
      }}
    >
      <Download size={16} />
      Install Krikbuzz Live
    </button>
  );
}

const alertPath = 'matches/demo/alerts';
const decode = (value) =>
  Uint8Array.from(
    atob(
      value
        .replaceAll('-', '+')
        .replaceAll('_', '/')
        .padEnd(Math.ceil(value.length / 4) * 4, '=')
    ),
    (s) => s.charCodeAt(0)
  );

export function WicketAlerts({ userId, offline, signIn }) {
  const dialog = useRef(null);
  const [key, setKey] = useState('');
  const [enabled, update] = useState(false);
  const [busy, wait] = useState(false);
  const [note, report] = useState('');
  const available =
    window.isSecureContext &&
    'Notification' in window &&
    'PushManager' in window &&
    'serviceWorker' in navigator;
  useEffect(() => {
    let stale = false;
    update(false);
    report('');
    wait(false);
    if (!available || offline) return;
    async function refresh() {
      const { publicKey } = await api(alertPath);
      if (stale) return;
      setKey(publicKey || '');
      if (!publicKey || !userId) return;
      wait(true);
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription && !stale) {
        const { active } = await api(alertPath, {
          userId,
          body: { action: 'status', subscription },
        });
        if (!stale) update(active);
      }
    }
    refresh()
      .catch(() => {
        if (!stale) report('Unable to check alerts. Please try again.');
      })
      .finally(() => {
        if (!stale) wait(false);
      });
    return () => {
      stale = true;
    };
  }, [available, userId, offline]);

  async function toggle() {
    if (!userId) {
      dialog.current.close();
      signIn();
      return;
    }
    wait(true);
    report('');
    let added;
    try {
      if (!enabled && (await Notification.requestPermission()) !== 'granted') {
        report('Notifications are blocked. Check this site’s browser permissions.');
        return;
      }
      const { pushManager } = await navigator.serviceWorker.ready;
      let subscription = await pushManager.getSubscription();
      if (enabled) {
        if (subscription) {
          await api(alertPath, { userId, body: { action: 'disable', subscription } });
          await subscription.unsubscribe();
        }
        update(false);
        report('Wicket alerts turned off.');
      } else {
        if (!subscription) {
          added = await pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: decode(key),
          });
          subscription = added;
        }
        await api(alertPath, { userId, body: { action: 'enable', subscription } });
        update(true);
        report('Wicket alerts turned on for this browser.');
      }
    } catch (error) {
      if (added) await added.unsubscribe().catch(() => {});
      report(error.message || 'Cannot change notification settings here.');
    } finally {
      wait(false);
    }
  }
  if (!key || !available) return null;
  return (
    <>
      <button
        className="icon alert-button"
        aria-label="Wicket alerts"
        aria-pressed={enabled}
        title="Wicket alerts"
        onClick={() => dialog.current.showModal()}
      >
        {enabled ? <BellRing /> : <Bell />}
      </button>
      <dialog className="alerts-modal" ref={dialog} aria-labelledby="alert-heading">
        <button
          className="icon close"
          aria-label="Close wicket alerts"
          onClick={() => dialog.current.close()}
        >
          <X />
        </button>
        <h2 id="alert-heading">
          <Bell /> Wicket alerts
        </h2>
        <p>
          Get a notification for every wicket in the demo. Rounds repeat automatically, so alerts
          may be frequent.
        </p>
        <p>One browser per account. Alerts stay on after sign-out until you turn them off.</p>
        <button className="primary" disabled={busy || offline} onClick={toggle}>
          {offline
            ? 'Reconnect to change alerts'
            : busy
              ? 'Checking…'
              : !userId
                ? 'Sign in to manage alerts'
                : enabled
                  ? 'Turn off alerts'
                  : 'Turn on alerts'}
        </button>
        <small role="status">{note}</small>
      </dialog>
    </>
  );
}

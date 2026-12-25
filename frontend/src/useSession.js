import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './useMatch.js';

export function useSession() {
  const [session, setSession] = useState(null);
  const [checking, setChecking] = useState(navigator.onLine);
  const version = useRef(0);
  const channel = useRef(null);

  const update = useCallback((data, notify = true) => {
    version.current++;
    setSession(data?.user ? data : null);
    setChecking(false);
    // A tab should always ask the server who is signed in.
    if (notify) channel.current?.postMessage('changed');
  }, []);

  useEffect(() => {
    let retry;
    let delay = 2000;
    async function restore() {
      clearTimeout(retry);
      if (!navigator.onLine) {
        setChecking(false);
        return;
      }
      const request = ++version.current;
      try {
        const data = await api('auth/browser/session', { signal: AbortSignal.timeout(12000) });
        if (version.current !== request) return;
        delay = 2000;
        update(data, false);
      } catch {
        if (version.current !== request) return;
        // A cold start or a network interruption is not a logout.
        setChecking(false);
        retry = setTimeout(restore, delay);
        delay = Math.min(30000, delay * 2);
      }
    }
    if ('BroadcastChannel' in window) {
      channel.current = new BroadcastChannel('krikbuzz-account');
      channel.current.onmessage = restore;
    }
    const events = ['online', 'focus', 'krikbuzz-session-changed'];
    for (const event of events) window.addEventListener(event, restore);
    restore();
    return () => {
      version.current++;
      clearTimeout(retry);
      channel.current?.close();
      channel.current = null;
      for (const event of events) window.removeEventListener(event, restore);
    };
  }, [update]);

  useEffect(() => {
    if (!session) return;
    const timer = setTimeout(() => update(null, false), session.remainingMs);
    return () => clearTimeout(timer);
  }, [session, update]);

  return { session, setSession: update, checking };
}

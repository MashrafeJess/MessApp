import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, memberIdFromToken, setUnauthorizedHandler } from './api';
import * as storage from './storage';
import type { AuthResponse, Role } from './types';

/** Exported so crash recovery can clear a corrupt session without the context. */
export const SESSION_STORAGE_KEY = 'messapp.session';
const KEY = SESSION_STORAGE_KEY;

export type Session = {
  token: string;
  role: Role;
  name: string;
  expiresAt: string;
  memberId: number | null;
};

type SessionContextValue = {
  session: Session | null;
  restoring: boolean;
  signIn: (phone: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  isManager: boolean;
  /** Why the session ended, when the server ended it rather than the user. */
  endedReason: string | null;
  clearEndedReason: () => void;
};

const SessionContext = createContext<SessionContextValue | null>(null);

function toSession(auth: AuthResponse): Session {
  return {
    token: auth.token,
    role: auth.role,
    name: auth.name,
    expiresAt: auth.expiresAt,
    memberId: memberIdFromToken(auth.token),
  };
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [restoring, setRestoring] = useState(true);
  const [endedReason, setEndedReason] = useState<string | null>(null);
  // Several requests can fail together; only the first should end the session.
  const ending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const stored = await storage.getItem(KEY);
      if (!cancelled && stored) {
        try {
          const parsed = JSON.parse(stored) as Session;
          // Don't restore a token the API will already reject.
          if (parsed?.token && new Date(parsed.expiresAt).getTime() > Date.now()) {
            setSession(parsed);
          } else {
            await storage.removeItem(KEY);
          }
        } catch {
          await storage.removeItem(KEY);
        }
      }
      if (!cancelled) setRestoring(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const signIn = useCallback(async (phone: string, password: string) => {
    const auth = await api.login(phone, password);
    const next = toSession(auth);
    ending.current = false;
    setEndedReason(null);
    setSession(next);
    await storage.setItem(KEY, JSON.stringify(next));
  }, []);

  const endSession = useCallback(async (reason: string | null) => {
    setSession(null);
    setEndedReason(reason);
    await storage.removeItem(KEY);
  }, []);

  const signOut = useCallback(async () => {
    ending.current = false;
    await endSession(null);
  }, [endSession]);

  const clearEndedReason = useCallback(() => setEndedReason(null), []);

  // The API client has no access to React state, so it calls back in here.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      if (ending.current) return;
      ending.current = true;
      void endSession('Your session ended. Sign in again to continue.');
    });
    return () => setUnauthorizedHandler(null);
  }, [endSession]);

  const value = useMemo<SessionContextValue>(
    () => ({
      session, restoring, signIn, signOut,
      isManager: session?.role === 'Manager',
      endedReason, clearEndedReason,
    }),
    [session, restoring, signIn, signOut, endedReason, clearEndedReason],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) throw new Error('useSession must be used inside a SessionProvider.');
  return ctx;
}

/** Convenience for screens: the token, guaranteed non-null once signed in. */
export function useToken(): string {
  const { session } = useSession();
  return session?.token ?? '';
}

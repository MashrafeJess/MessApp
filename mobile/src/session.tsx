import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, memberIdFromToken } from './api';
import * as storage from './storage';
import type { AuthResponse, Role } from './types';

const KEY = 'messapp.session';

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
    setSession(next);
    await storage.setItem(KEY, JSON.stringify(next));
  }, []);

  const signOut = useCallback(async () => {
    setSession(null);
    await storage.removeItem(KEY);
  }, []);

  const value = useMemo<SessionContextValue>(
    () => ({ session, restoring, signIn, signOut, isManager: session?.role === 'Manager' }),
    [session, restoring, signIn, signOut],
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

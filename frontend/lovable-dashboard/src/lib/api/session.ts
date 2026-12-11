import { useSyncExternalStore } from "react";
import type { User } from "./types";

export type Mode = "demo" | "live";
export interface Session { mode: Mode; baseUrl: string; token: string | null; user: User | null; expiresAt: number | null }

const KEY = "apiforge.session";
const DEFAULT_API_URL = import.meta.env.VITE_API_BASE_URL?.trim() || "http://localhost:8080";
const DEFAULT: Session = { mode: "demo", baseUrl: DEFAULT_API_URL, token: null, user: null, expiresAt: null };
let state: Session = DEFAULT;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...DEFAULT, ...(JSON.parse(raw) as Partial<Session>) };
  } catch { /* ignore */ }
}

export function getSession(): Session { load(); return state; }

export function setSession(patch: Partial<Session>) {
  load();
  state = { ...state, ...patch };
  localStorage.setItem(KEY, JSON.stringify(state));
  listeners.forEach((l) => l());
}

export function signOut() { setSession({ token: null, user: null, expiresAt: null }); }

export function isSignedIn(s: Session = getSession()) {
  return !!s.token && !!s.user && (s.expiresAt === null || s.expiresAt > Date.now());
}

export function useSession(): Session {
  return useSyncExternalStore(
    (cb) => { listeners.add(cb); return () => listeners.delete(cb); },
    getSession,
    () => DEFAULT,
  );
}

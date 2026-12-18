import React, { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import type { ClientRole } from "@hr360/hr-core";
import { supabase } from "../lib/supabase";

interface AuthState {
  session: Session | null;
  user: User | null;
  roles: ClientRole[];
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<string | null>;
  apiFetch: (path: string, init?: RequestInit) => Promise<Response>;
  hasAnyRole: (allowed: ClientRole[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [roles, setRoles] = useState<ClientRole[]>([]);
  const [loading, setLoading] = useState(true);

  async function loadUserRoles(userId: string) {
    if (!supabase) return;
    const { data } = await supabase
      .from("user_roles")
      .select("expires_at, roles(name)")
      .eq("user_id", userId);

    const nowIso = new Date().toISOString();
    const active: ClientRole[] = [];
    for (const row of data ?? []) {
      const typedRow = row as unknown as {
        expires_at: string | null;
        roles: { name: ClientRole } | { name: ClientRole }[] | null;
      };
      if (typedRow.expires_at && typedRow.expires_at <= nowIso) continue;
      const roleObj = Array.isArray(typedRow.roles)
        ? typedRow.roles[0]
        : typedRow.roles;
      if (roleObj?.name) active.push(roleObj.name);
    }
    setRoles(active);
  }

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }

    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session?.user) {
        loadUserRoles(data.session.user.id).finally(() => setLoading(false));
      } else {
        setLoading(false);
      }
    });

    const { data: sub } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        setSession(nextSession);
        if (nextSession?.user) {
          void loadUserRoles(nextSession.user.id);
        } else {
          setRoles([]);
        }
      }
    );

    return () => sub.subscription.unsubscribe();
  }, []);

  async function signIn(email: string, password: string): Promise<string | null> {
    if (!supabase) return "Supabase is not configured";
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    return error ? error.message : null;
  }

  async function signOut(): Promise<void> {
    if (!supabase) return;
    await supabase.auth.signOut();
    setRoles([]);
  }

  async function resetPassword(email: string): Promise<string | null> {
    if (!supabase) return "Supabase is not configured";
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    return error ? error.message : null;
  }

  async function apiFetch(path: string, init: RequestInit = {}) {
    const headers = new Headers(init.headers);
    if (session?.access_token) {
      headers.set("Authorization", `Bearer ${session.access_token}`);
    }
    if (init.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    return fetch(path, { ...init, headers });
  }

  function hasAnyRole(allowed: ClientRole[]): boolean {
    return roles.some((r) => allowed.includes(r));
  }

  return (
    <AuthContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        roles,
        loading,
        signIn,
        signOut,
        resetPassword,
        apiFetch,
        hasAnyRole,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}

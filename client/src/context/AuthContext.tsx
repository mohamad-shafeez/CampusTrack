import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { UserRole } from '@campustrack/shared';
import type { UserSummary } from '@/types';
import { getMe, login as loginRequest, logout as logoutRequest } from '@/services/api-client';

interface AuthContextValue {
  user: UserSummary | null;
  loading: boolean;
  refresh: () => Promise<UserSummary | null>;
  login: (identifier: string, password: string) => Promise<UserSummary>;
  logout: () => Promise<void>;
  setUser: (user: UserSummary | null) => void;
  hasRole: (...roles: UserRole[]) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (): Promise<UserSummary | null> => {
    try {
      const result = await getMe();
      setUser(result.user);
      return result.user;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (identifier: string, password: string) => {
    const result = await loginRequest(identifier, password);
    setUser(result.user);
    return result.user;
  }, []);

  const logout = useCallback(async () => {
    try {
      await logoutRequest();
    } finally {
      setUser(null);
    }
  }, []);

  const hasRole = useCallback(
    (...roles: UserRole[]) => Boolean(user && roles.includes(user.role)),
    [user]
  );

  const value = useMemo<AuthContextValue>(
    () => ({ user, loading, refresh, login, logout, setUser, hasRole }),
    [user, loading, refresh, login, logout, hasRole]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// The provider module and its consumer hook are intentionally colocated.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return context;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api.js';
import { clearAssetCache } from './assetCache.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(Boolean(getToken()));

  const logout = useCallback(() => {
    setToken(null);
    clearAssetCache();
    setUser(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (getToken()) {
      api.me().then((r) => setUser(r.user), () => {}).finally(() => setLoading(false));
    }
  }, [logout]);

  const value = useMemo(() => ({
    user,
    loading,
    logout,
    async authenticate(mode, fields) {
      const r = await api[mode](fields);
      setToken(r.token);
      setUser(r.user);
    },
    setCredits: (credits) => setUser((u) => u && { ...u, credits }),
  }), [user, loading, logout]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

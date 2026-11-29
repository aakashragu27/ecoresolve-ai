import { useCallback, useEffect, useMemo, useState } from 'react';
import { TOKEN_KEY } from '../api/client.js';
import { fetchMe, loginUser, registerUser } from '../api/auth.js';
import { AuthContext } from './useAuth.js';

// Holds the signed-in user for the whole app.
// The token lives in localStorage so a refresh keeps the user signed in (JWT valid 7 days).
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  // "checking" while a stored token is verified with GET /api/auth/me
  const [checking, setChecking] = useState(() => Boolean(localStorage.getItem(TOKEN_KEY)));

  const logout = useCallback(() => {
    localStorage.removeItem(TOKEN_KEY); // FR-02: log out clears the token
    setUser(null);
  }, []);

  useEffect(() => {
    if (!localStorage.getItem(TOKEN_KEY)) return;
    fetchMe()
      .then(setUser)
      .catch(logout)
      .finally(() => setChecking(false));
  }, [logout]);

  // The API client fires this when any request comes back 401
  useEffect(() => {
    window.addEventListener('auth:expired', logout);
    return () => window.removeEventListener('auth:expired', logout);
  }, [logout]);

  const startSession = useCallback(({ token, user: u }) => {
    localStorage.setItem(TOKEN_KEY, token);
    setUser(u);
    return u;
  }, []);

  const login = useCallback((email, password) => loginUser({ email, password }).then(startSession), [startSession]);
  const register = useCallback((body) => registerUser(body).then(startSession), [startSession]);

  const value = useMemo(
    () => ({ user, checking, login, register, logout }),
    [user, checking, login, register, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

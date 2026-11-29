import { createContext, useContext } from 'react';

// Kept apart from AuthContext.jsx so that file exports only a component (Fast Refresh)
export const AuthContext = createContext(null);

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export const isReviewer = (user) => user?.role === 'reviewer' || user?.role === 'admin';

// Where each role lands after signing in
export const homeFor = (user) => (isReviewer(user) ? '/admin' : '/my-reports');

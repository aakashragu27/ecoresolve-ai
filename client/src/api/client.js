import axios from 'axios';

export const TOKEN_KEY = 'ecoresolve-token';

// VITE_API_URL is the API's address without /api, e.g. https://ecoresolve-api.onrender.com.
// Left empty in local development, the Vite dev server proxies /api to localhost:4000.
const api = axios.create({
  baseURL: `${import.meta.env.VITE_API_URL || ''}/api`,
  timeout: 60_000, // Render's free tier can take ~50 s to wake up
});

// Attach the JWT to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired or invalid token signs the user out everywhere (AuthContext listens)
api.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response?.status === 401 && localStorage.getItem(TOKEN_KEY)) {
      window.dispatchEvent(new Event('auth:expired'));
    }
    return Promise.reject(err);
  },
);

// Turns any API error into one readable sentence plus per-field messages
export function readError(err) {
  const apiError = err?.response?.data?.error;
  if (apiError) return { message: apiError.message, fields: apiError.details || {} };
  if (err?.code === 'ECONNABORTED') {
    return { message: 'The server took too long to answer. Try again in a minute.', fields: {} };
  }
  return { message: 'Could not reach the server. Check your connection and try again.', fields: {} };
}

export default api;

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // With VITE_API_URL empty, /api calls go to the local Express API
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
})

import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { loadEnv } from 'vite'
import { assertPublicBackendConfig } from './src/lib/publicBackendConfig.ts'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  assertPublicBackendConfig(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY)
  if (env.VITE_SUPABASE_ANON_KEY) assertPublicBackendConfig(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY)
  return {
  plugins: [react()],
  // Supabase invite/recovery links redirect to http://localhost:3000/. Serve the dev and preview
  // servers on that exact origin so the one-time callback can be consumed locally.
  server: { port: 3000, strictPort: true },
  preview: { port: 3000, strictPort: true },
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    css: false,
  },
  }
})

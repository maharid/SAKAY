import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The public SAKAY website: a static, informational page. It reads no environment variable, holds no key and calls no API
// (no Supabase, no SAKAY backend), so there is nothing here that could fall back to a production project.
export default defineConfig({
  build: {
    // nothing of the source is shipped to the browser, and no console.* / debugger in the production bundle (same as the other apps)
    sourcemap: false,
    rolldownOptions: { output: { minify: { compress: { dropConsole: true, dropDebugger: true } } } },
  },
  server: { port: 5177 },
  preview: { port: 4177 },
  plugins: [react()],
})

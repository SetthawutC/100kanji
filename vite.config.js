import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  base: './',
  server: { host: '127.0.0.1' },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'vocabulary', test: /words\.json$/ },
            { name: 'characters', test: /(kanji|thai|preferred|gemini)\.json$/ }
          ]
        }
      }
    }
  },
  plugins: [react(), tailwindcss()]
})

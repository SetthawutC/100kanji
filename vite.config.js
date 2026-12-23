import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { prepareTranslations } from './scripts/translate.mjs'

export default defineConfig(async ({command, mode, isPreview}) => {
  const env = loadEnv(mode, process.cwd(), 'GEMINI_')
  if (command === 'build') await prepareTranslations(env)
  return {
    base: './',
    server: {host:'127.0.0.1'},
    build: {
      rolldownOptions: {
        output: {codeSplitting:{groups:[
          {name:'vocabulary',test:/words\.json$/},
          {name:'characters',test:/(kanji|thai|preferred|gemini)\.json$/}
        ]}}
      }
    },
    plugins: [
      react(), tailwindcss(),
      {
        name: 'prepare-dictionary',
        apply: 'serve',
        configureServer() {
          // Generate static data locally without exposing credentials or adding an API route.
          if (!isPreview) void prepareTranslations(env).catch(() => {
            console.warn('อ่านข้อมูลสำหรับ Gemini ไม่สำเร็จ ใช้คำแปลสำรอง')
          })
        }
      }
    ]
  }
})

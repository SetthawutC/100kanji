import { createServer } from 'vite'

export default async function setup() {
  process.env.GEMINI_API_KEY = ''
  const server = await createServer({
    cacheDir:'node_modules/.vite-playwright',
    server:{host:'127.0.0.1',port:5296,strictPort:true}
  })
  await server.listen()
  return () => server.close()
}

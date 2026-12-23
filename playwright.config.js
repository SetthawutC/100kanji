import {defineConfig} from '@playwright/test'

export default defineConfig({
  testDir:'tests',
  testMatch: '**/*.spec.js',
  workers:1,
  expect:{timeout:12000},
  globalSetup: './tests/server.js',
  use: {
    baseURL:'http://127.0.0.1:5296',
    launchOptions:{executablePath: process.env.CHROMIUM_PATH},
    viewport:{width:1440,height:970},
    timezoneId:'Asia/Bangkok'
  }
})

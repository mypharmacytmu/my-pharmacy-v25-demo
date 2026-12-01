import { defineConfig } from '@playwright/test';
const deployedUrl = process.env.DEMO_PAGES_URL;
const executablePath = process.env.PHARMACY_CHROMIUM;
export default defineConfig({
  testDir: 'tests',
  testMatch: '**/phase2b-demo.e2e.ts',
  workers: 1,
  timeout: 90000,
  use: {
    baseURL: deployedUrl ?? 'http://127.0.0.1:4193/my-pharmacy-v25-demo/',
    acceptDownloads: true,
    launchOptions: {
      executablePath,
      args: [
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    },
  },
  webServer: deployedUrl ? undefined : {
    command: 'npm run preview -- --host 127.0.0.1 --port 4193 --strictPort',
    url: 'http://127.0.0.1:4193/my-pharmacy-v25-demo/',
    timeout: 30000,
  },
});

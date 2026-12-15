# End-to-end tests

Playwright is configured in `client/playwright.config.ts`.

The Phase 1 smoke test checks that the foundation shell renders and the primary navigation is visible. Playwright starts the client dev server automatically through `webServer`, or reuses one already running at `http://localhost:5173`:

```powershell
cd client
npx playwright install chromium
npm run test:e2e
```

Set `E2E_BASE_URL` if the application is served from another URL.

The E2E command is intentionally separate from `npm test`, so unit/API/UI tests do not require a running app or a Playwright browser download.

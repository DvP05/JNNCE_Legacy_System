# JNNCE Legacy frontend

Next.js 15 app. Needs the API on `NEXT_PUBLIC_API_URL` (default `http://localhost:8000`).

- `npm run dev` - dev server on port 3000
- `npm test` - unit tests (Vitest)
- `npm run e2e` - Playwright smoke tests (desktop and 375px phone). Starts the API and web servers if they are not already running; needs the seeded database.

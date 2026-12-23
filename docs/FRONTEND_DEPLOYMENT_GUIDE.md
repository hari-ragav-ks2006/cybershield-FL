# CyberShield FL — Frontend Build and Hosting Guide

## Local Development Setup

1. Ensure Node.js (`v26.14.0` tested) and `npm` (`11.21.3` tested) are installed.
2. Install dependencies inside `frontend/`:
   ```powershell
   cd frontend
   npm.cmd ci
   ```
3. Configure frontend environment (optional; defaults to `http://127.0.0.1:8000`):
   ```env
   VITE_API_BASE_URL=http://127.0.0.1:8000
   ```
4. Run lint, TypeScript checks, and production build:
   ```powershell
   npm.cmd run lint
   npm.cmd run typecheck
   npm.cmd run build
   ```
5. Start the Vite dev server on port `5173`:
   ```powershell
   npm.cmd run dev
   ```

---

## Static hosting

Use `frontend` as the project root, `npm run build` as the build command and `dist` as the output directory. The included Vercel configuration handles browser routes and response headers. Other hosts should serve `index.html` on navigation to a client route such as `/experiments/3`.

Leave `VITE_API_BASE_URL` unset for a recorded preview. On non-local hosts the preview uses packaged experiment summaries, shows the network architecture and disables inference. Run `npm run test:preview` after the build to check this behavior in Chrome. No hosted service was provisioned.

## Connected deployment

Set `VITE_API_BASE_URL` to the HTTPS address of an authenticated gateway before building. The gateway must authorize each operation and keep any upstream credentials on the server. Configure the API for production, use exact HTTPS origins, configure database TLS and provision the reviewed checkpoints outside the public site. Never place secrets in browser build variables. Validate the deployment separately before enabling public traffic.

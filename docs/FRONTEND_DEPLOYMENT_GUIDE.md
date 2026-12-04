# CyberShield FL — Frontend Build & Future Vercel Hosting Guide

## Local Development Setup

1. Ensure Node.js (`v26.14.0` tested) and `npm` (`11.21.3` tested) are installed.
2. Install dependencies inside `frontend/`:
   ```powershell
   cd frontend
   npm.cmd install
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

## Future Vercel Hosting Compatibility (Frontend Only)

During Phase 5, the frontend was built and tested locally only; **no Vercel project or deployment was created**.

When hosting the frontend on Vercel in a future phase:

1. **Root Directory:** Set Vercel's project Root Directory to `frontend`.
2. **Build Settings:**
   - Build Command: `npm run build`
   - Output Directory: `dist`
3. **SPA Routing Fallback:** [frontend/vercel.json](../frontend/vercel.json) rewrites all routes (`/experiments`, `/experiments/:id`, `/clients`, `/models`, `/predict`, etc.) to `/index.html` so deep links and browser refreshes work seamlessly.
4. **Backend Connectivity Limitation:**
   - A publicly hosted Vercel frontend **cannot** connect to a developer's `http://127.0.0.1:8000` localhost backend.
   - Before deploying publicly, deploy the FastAPI backend + PostgreSQL database to an externally reachable HTTPS URL, set `VITE_API_BASE_URL` in Vercel environment variables to that hosted backend URL, and add the exact approved Vercel Preview/Production origin(s) to the backend's `CORS_ORIGINS` setting (avoid `allow_origins=["*"]`).
5. **Security Notes:**
   - Never expose local `.env` files, database credentials, `ml/data/raw/` CSVs, or server filesystem paths in frontend builds (`VITE_*` variables are embedded into client-side JS bundles).

# Changelog

## 2026-10-23 — Node.js security update

- Docker image: `node:22-alpine` → pinned `node:22.23.4-alpine3.24` (build and runtime stages).
- Why: Node.js security release of 2026-10-21 (fixed in 22.23.4 / 24.22.1). The floating
  `22-alpine` tag silently kept whatever Node was cached at the last build (production ran 22.22.0).
- WebLens has no Next.js / sharp dependency, so the Next.js image-optimizer advisories of
  2026-10-22 do not apply.
- Going forward: bump the `FROM` tag explicitly on each Node security release; the Dockerfile
  still runs `npm install` without the lockfile (`COPY package.json` only), so dependency versions
  within `^` ranges can drift between builds — switch to `COPY package*.json` + `npm ci` if that matters.

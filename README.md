# DÔCTÔLI — ops

Web console (Next.js).

| | |
|---|---|
| Open | `http://SERVER_IP:3002` |
| Backend | `http://SERVER_IP:3008`, or the organisation variable `API_URL` if set (repo `doctoli-backend`) |
| Deploy | every push to `main` (Actions › Deploy) |

Secrets used (organisation): `SERVER_IP`, `SERVER_USER`, `SERVER_SSH_KEY`.

This repository is exported from the DÔCTÔLI monorepo (`node deploy/export.mjs ops`).
`packages/` is a copy of the shared code: change it in the monorepo, then export again.

Run locally:

```
npm install
npm run dev -w apps/ops
```

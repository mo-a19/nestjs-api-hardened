# NestJS API

An API starting point with accounts, sessions, roles, private file uploads and Swagger documentation.

**Stack:** NestJS 11, TypeScript, PostgreSQL, Prisma 7, Passport and JWT, Jest, Supertest.

## What was fixed

This started as an open-source starter with unit tests that used only fake parts. Running it end to end showed these problems. Each fix has a test, unless it says otherwise.

| Problem | Now |
| --- | --- |
| Old refresh tokens never stopped working. They were hashed with bcrypt, which reads only the first 72 characters, and those are always the same for one user | Every refresh token works once. If a copied one comes back, the session ends |
| Signing in on a second device signed out the first one | Every device has its own session |
| After signing out, the access token still worked | It stops at once, also when an admin blocks the person |
| Any signed-in person could delete any file, or get a link to it | Files belong to one person |
| Files in local storage could never be opened | There is a download route |
| The file type was whatever the sender claimed | The content of the file is checked |
| A file was read into memory completely before its size was checked | The upload stops at the limit |
| A removed account could still sign in | It cannot |
| "Ann@example.com" and "ann@example.com" were two accounts | One account |
| Two people registering the same name together got a server error | One succeeds, and the other gets a clear answer |
| Going back a page in the user list lost a person and gave a wrong cursor | Forward and back give the same pages |
| Broken JSON, a huge request or a wrong cursor gave "server error" | 400 or 413 with a reason |
| Everybody behind one proxy shared one rate limit | `TRUST_PROXY` setting |
| Names like 李 or Şule were refused | All alphabets work |
| The README promised user editing, removing and end-to-end tests that did not exist | They exist |
| The example secret was long enough to be accepted on a real server | The example file is empty (no automatic test) |

## Run it on your computer

You need Node.js 22. You do not need Docker or a paid service.

```bash
npm install
cp .env.example .env.local
npm run db:local
```

`npm run db:local` prints a database address. Put it in `.env.local` as `DATABASE_URL`, set `DATABASE_POOL=1`, and make a `JWT_SECRET` with the command written in that file. Then, in a second window:

```bash
npm run dev
```

Open http://localhost:3000/api for the documentation, where you can try every route.

To make yourself an admin, first register, then run:

```bash
npm run make-admin -- you@example.com
```

For another PostgreSQL, run `npm run db:migrate` once with its address in `.env.local`.

## Routes

All routes start with `/api/v1`.

| Route | Who | What |
| --- | --- | --- |
| `POST /auth/register`, `/auth/login` | everybody | Account and access token. The refresh token goes in a safe cookie |
| `POST /auth/refresh`, `/auth/logout` | everybody | New token, or sign out on this device |
| `GET /auth/me`, `POST /auth/change-password` | signed in | My account |
| `POST /files`, `GET /files` | signed in | Upload 1 to 5 files, or list mine |
| `GET /files/:id/content`, `DELETE /files/:id` | owner | Download or delete |
| `GET /users`, `/users/cursor`, `/users/:id` | admin | People, with two kinds of paging |
| `PATCH /users/:id`, `DELETE /users/:id` | admin | Role, block, remove. The last admin always stays |
| `GET /health` | everybody | Is the database there? |

## Checks

```bash
npm test && npm run typecheck && npm run lint && npm run build
```

There are 22 end-to-end tests on a real PostgreSQL that runs in memory, and 64 small unit tests. GitHub runs all checks on every push.

## Limits

- Saving files on Amazon S3 was not tested with a real account.
- The app sends no emails, so there is no email confirmation and no password reset.
- The rate limit is kept in memory. With more than one server, use a shared store such as Redis.
- Files are not checked for viruses.

## License

MIT, see [LICENSE](LICENSE). Based on [nestjs-api-starter](https://github.com/kaungkhantdev/nestjs-api-starter).

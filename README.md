# Assignment Reminder App

A Vercel-ready classroom assignment reminder app. Authenticated users can create Classrooms, become admins, invite members with real `/join/:code` links, and manage shared assignment deadlines from one database-backed source of truth. Members see the same shared assignments while keeping their own personal completion status.

## Technology stack

- Frontend: static HTML/CSS/vanilla JavaScript single-page app served from `index.html`.
- Backend: Vercel Serverless Functions under `api/`.
- Database: Vercel KV / Upstash REST API via `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
- Authentication: signed HttpOnly cookie sessions using `AUTH_SECRET` and PBKDF2 password hashing.

## Setup

1. Install Node.js 18+.
2. Copy environment variables:

```bash
cp .env.example .env
```

3. Fill in:

```text
AUTH_SECRET=replace-with-a-long-random-secret
APP_URL=http://localhost:3000
KV_REST_API_URL=your-upstash-rest-url
KV_REST_API_TOKEN=your-upstash-rest-token
```

4. Run locally with Vercel CLI:

```bash
npx vercel dev
```

The app uses Vercel rewrites so `/dashboard`, `/classrooms/:id`, `/account`, and `/join/:code` all load the SPA while API calls reach serverless functions.

## Classroom architecture

The database stores relational-style collections in KV:

- `users`: `id`, `name`, `email`, `passwordHash`, notification settings, timestamps.
- `classrooms`: `id`, `name`, `createdBy`, unique `joinCode`, timestamps.
- `members`: `classroomId`, `userId`, per-classroom role (`ADMIN` or `MEMBER`).
- `assignments`: shared classroom assignments with `classroomId`, `title`, `description`, `dueDate`, `priority`, `createdBy`.
- `statuses`: personal user completion state for each assignment.

The backend derives identity from the signed session cookie and never trusts client-provided user ids or roles.

## Admin → Invite → Member → Shared Assignment flow

1. User A registers or logs in.
2. User A creates a Classroom named `SAGE`.
3. The API creates the Classroom, stores a unique join code, and creates an `ADMIN` membership for User A.
4. User A opens the Classroom and copies the generated invite link, for example `https://your-app.vercel.app/join/ABC123`.
5. User B opens that link while logged out and sees the invitation landing page.
6. User B registers or signs in; the `next` URL preserves `/join/ABC123`.
7. User B clicks **Join Classroom**.
8. The API verifies the invitation, prevents duplicate memberships, and creates a `MEMBER` membership.
9. User A creates assignments in `SAGE`.
10. Assignments are stored once in the shared database and visible to every `SAGE` member.
11. Each member can mark their own completion status without changing anyone else's status.

## API overview

Authentication:

```text
POST   /api/auth/register
POST   /api/auth/login
POST   /api/auth/logout
GET    /api/auth/me
PATCH  /api/auth/me
PATCH  /api/auth/password
```

Classrooms:

```text
POST   /api/classrooms
GET    /api/classrooms
GET    /api/classrooms/:id
PATCH  /api/classrooms/:id
DELETE /api/classrooms/:id
```

Invitations:

```text
POST   /api/classrooms/:id/invite
POST   /api/classrooms/:id/invite/regenerate
GET    /api/join/:code
POST   /api/join/:code
```

Members:

```text
GET    /api/classrooms/:id/members
DELETE /api/classrooms/:id/members/:userId
POST   /api/classrooms/:id/leave
```

Assignments:

```text
GET    /api/classrooms/:id/assignments
POST   /api/classrooms/:id/assignments
PATCH  /api/classrooms/:id/assignments/:assignmentId
DELETE /api/classrooms/:id/assignments/:assignmentId
PATCH  /api/classrooms/:id/assignments/:assignmentId/status
```

## Security and permissions

- Passwords are hashed with PBKDF2 and are never returned by APIs.
- Sessions are signed HttpOnly cookies.
- Protected APIs require an authenticated user.
- Classroom APIs verify membership before returning data.
- Admin APIs verify per-classroom `ADMIN` role server-side.
- Regenerating an invite changes the persisted join code, making the old URL invalid.
- Duplicate classroom memberships are prevented.

## Testing

Run syntax checks and the end-to-end API flow test:

```bash
node --check lib-classroom-app.js
find api -name '*.js' -print0 | xargs -0 -n1 node --check
node --check script.js
node tests.js
```

`tests.js` covers registration, duplicate registration prevention, login/session behavior through registration cookies, classroom creation, admin membership, invitation joining, duplicate membership prevention, member authorization failure for admin assignment creation, shared assignment visibility, personal status updates, invite regeneration, old invite invalidation, and unauthenticated API rejection.

## Production deployment

Set the `.env.example` variables in Vercel project settings. `APP_URL` should be the deployed public URL so generated invite links work in production. The app fails clearly if production-only secrets or KV credentials are missing.

# Assignment Deadline Notifier

A small browser-based planner that helps students track assignment deadlines, receive reminders, and optionally join a teacher-managed class team where deadlines sync to everyone.

## Features

- Add assignment title, subject, deadline, reminder window, and notes.
- Choose a reminder 3 or 4 days before the due date.
- See visual due-soon, overdue, and submitted states.
- Enable browser notifications for reminders while the page is open.
- Keep assignments saved in local storage between visits.
- Create an admin team, share a join link, and sync one teacher-managed assignment list to all joined students.

## How to use locally

1. Open `index.html` in a modern browser for personal local-only planning.
2. Click **Enable browser alerts** if you want desktop notifications.
3. Add assignment details and choose the reminder timing.
4. Mark an assignment as submitted once you have uploaded it.

> Browser notifications only work after permission is granted and while the page is open. The dashboard reminder banner still appears without notification permission.

## Team sync flow

Team sync is designed to work like a lightweight classroom:

1. The teacher/admin deploys the app to Vercel with KV storage configured.
2. The admin opens the dashboard and clicks **Create admin team**.
3. The app creates a team and returns two URLs:
   - an admin URL containing a private admin token for the teacher
   - a student join URL containing only the team id
4. The admin shares the student join URL with the class.
5. Students open the join URL and receive the same assignment list in read-only mode.
6. When the admin adds, deletes, or marks assignments submitted, the dashboard pushes the updated list to `/api/team-assignments`.
7. Joined students pull the latest team assignments automatically and can also click **Sync now**.

The same assignment data model is reused for personal and team assignments, so synced items still support due-soon, overdue, submitted, delete, clear-submitted, reminder timing, browser notifications, and dashboard counts.

## API endpoints

### Create a team

```bash
curl -X POST https://your-vercel-app.vercel.app/api/team \
  -H "Content-Type: application/json" \
  -d '{"name":"Data Structures Section A"}'
```

Successful responses include:

- `team.id`
- `adminUrl` for the teacher/admin
- `joinUrl` for students

### Read team assignments

```bash
curl "https://your-vercel-app.vercel.app/api/team-assignments?teamId=TEAM_ID"
```

### Update team assignments as admin

```bash
curl -X PUT "https://your-vercel-app.vercel.app/api/team-assignments?teamId=TEAM_ID" \
  -H "Content-Type: application/json" \
  -d '{
    "adminToken": "ADMIN_TOKEN_FROM_ADMIN_URL",
    "assignments": [
      {
        "id": "assignment-id",
        "title": "Assignment 3",
        "course": "Data Structures",
        "deadline": "2026-08-18",
        "reminderDays": 3,
        "notes": "Upload before midnight.",
        "submitted": false,
        "notified": false,
        "createdAt": "2026-08-13T00:00:00.000Z"
      }
    ]
  }'
```

## Environment variables

Team sync requires Vercel KV/Upstash REST credentials on the deployed Vercel project:

- `KV_REST_API_URL`
- `KV_REST_API_TOKEN`

The student join link does not expose secrets. The admin token is only included in the private admin URL and is required for updates. Keep that admin URL private.

## Security notes

- Students can read a team assignment list with the join link, but cannot update it without the admin token.
- Serverless API routes validate request methods, required ids, assignment shape, assignment dates, and maximum assignment counts.
- No arbitrary HTML or JavaScript is executed from assignment data; rendered text is escaped in the browser.
- If KV environment variables are missing, team sync returns a clear configuration error instead of silently pretending to sync.

## Limitations

- Personal localStorage data is still browser-specific. Team sync stores the shared class list in Vercel KV so everyone can read the same admin-managed deadlines.
- Student mode is intentionally read-only for team assignments. Students can leave the team to return to personal-only planning.
- Browser notifications still depend on browser permission and the page being open.

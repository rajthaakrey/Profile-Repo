# Assignment Deadline Notifier

A small browser-based planner that helps students track assignments and remember to upload them before the deadline.

## Features

- Add assignment title, subject, deadline, reminder window, and notes.
- Choose a reminder 3 or 4 days before the due date.
- See visual due-soon, overdue, and submitted states.
- Enable browser notifications for reminders while the page is open.
- Keep assignments saved in local storage between visits.
- Import assignments from an external importer through a Vercel API validation endpoint and preview page.

## How to use

1. Open `index.html` in a modern browser or deploy the repository to Vercel.
2. Click **Enable browser alerts** if you want desktop notifications.
3. Add your assignment details and choose the reminder timing.
4. Mark an assignment as submitted once you have uploaded it.
5. Use the **Import assignments** section to copy the `/api/import` endpoint for an external importer.

> Browser notifications only work after permission is granted and while the page is open. The dashboard reminder banner still appears without notification permission.

## Import system

The import system lets an external browser importer or extension send assignment data to the app without directly changing a student's saved assignments. The serverless API validates and normalizes the incoming data, then returns an `importUrl` that opens the import preview page. The student chooses which assignments to import, and only then does the browser write them to the existing local storage assignment list.

### Expected JSON format

```json
{
  "assignments": [
    {
      "title": "Assignment 3",
      "course": "Data Structures",
      "deadline": "2026-08-18T23:59:00",
      "notes": ""
    }
  ]
}
```

- `assignments` must be a non-empty array with no more than 50 items.
- `title`, `course`, and `deadline` are required.
- `notes` is optional.
- Dates are normalized to the app's existing `YYYY-MM-DD` deadline format.
- Imported assignments default to a 3-day reminder so they behave like manually created assignments.

### Example external importer request

```bash
curl -X POST https://your-vercel-app.vercel.app/api/import \
  -H "Content-Type: application/json" \
  -d '{
    "assignments": [
      {
        "title": "Assignment 3",
        "course": "Data Structures",
        "deadline": "2026-08-18T23:59:00",
        "notes": "Upload the PDF before midnight."
      }
    ]
  }'
```

A successful response contains normalized assignments and an `importUrl` that can be opened for confirmation.

### Duplicate detection

The import preview compares each imported assignment to the current browser's local storage assignments using this stable key:

```text
course + title + normalized deadline
```

Matching assignments are labeled **Already added** and are unchecked by default. A student can still explicitly select one if they intentionally want a second copy.

### Why the API does not write to local storage

Local storage belongs to the user's browser, not the Vercel serverless function. Because `/api/import` runs on the server, it cannot directly update a user's local storage. The API is only the transport and validation layer; the `/import` preview page performs the final save after user confirmation.

### Browser extension path

A future extension can POST extracted assignment data to `/api/import`, read the returned `importUrl`, and open that URL in a tab. The existing preview page and local storage import flow can be reused without changing the dashboard storage model.

## Environment variables

No environment variables are required. Do not place secrets in client-side JavaScript; if authenticated imports are added later, keep tokens server-side and validate them inside the API route.

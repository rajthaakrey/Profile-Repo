const STORAGE_KEY = "assignment-deadline-notifier";
const DAY_IN_MS = 24 * 60 * 60 * 1000;
const DEFAULT_REMINDER_DAYS = 3;

function loadAssignments() {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
}

function saveAssignments(assignments) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments));
}

function createAssignment({ title, course, deadline, notes = "", reminderDays = DEFAULT_REMINDER_DAYS }) {
  return {
    id: crypto.randomUUID(),
    title: title.trim(),
    course: course.trim(),
    deadline,
    reminderDays: Number(reminderDays) || DEFAULT_REMINDER_DAYS,
    notes: notes.trim(),
    submitted: false,
    notified: false,
    createdAt: new Date().toISOString(),
  };
}

function getDuplicateKey(assignment) {
  return [assignment.course, assignment.title, assignment.deadline]
    .map((value) => String(value || "").trim().toLowerCase())
    .join("|");
}

function getExistingAssignmentKeys(assignments) {
  return new Set(assignments.map(getDuplicateKey));
}

function getDaysUntilDeadline(deadline) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const dueDate = new Date(`${deadline}T00:00:00`);
  return Math.ceil((dueDate - today) / DAY_IN_MS);
}

function formatDate(value, options = { dateStyle: "medium" }) {
  return new Intl.DateTimeFormat("en", options).format(new Date(`${value}T00:00:00`));
}

function escapeHtml(value) {
  return String(value || "").replace(/[&<>'"]/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "'": "&#39;",
    '"': "&quot;",
  }[character]));
}

window.AssignmentStore = {
  STORAGE_KEY,
  DEFAULT_REMINDER_DAYS,
  createAssignment,
  escapeHtml,
  formatDate,
  getDaysUntilDeadline,
  getDuplicateKey,
  getExistingAssignmentKeys,
  loadAssignments,
  saveAssignments,
};

const {
  createAssignment,
  escapeHtml,
  formatDate,
  getDaysUntilDeadline,
  loadAssignments,
  saveAssignments,
} = window.AssignmentStore;

const TEAM_STORAGE_KEY = "assignment-deadline-notifier-team";
const TEAM_SYNC_INTERVAL_MS = 60 * 1000;

const form = document.querySelector("#assignmentForm");
const list = document.querySelector("#assignmentList");
const alertBox = document.querySelector("#alertBox");
const countLabel = document.querySelector("#assignmentCount");
const notificationButton = document.querySelector("#notificationButton");
const clearCompletedButton = document.querySelector("#clearCompleted");
const deadlineInput = document.querySelector("#deadline");
const teamStatus = document.querySelector("#teamStatus");
const teamNameInput = document.querySelector("#teamName");
const createTeamButton = document.querySelector("#createTeamButton");
const joinTeamLinkInput = document.querySelector("#joinTeamLink");
const copyJoinLinkButton = document.querySelector("#copyJoinLink");
const syncNowButton = document.querySelector("#syncNowButton");
const leaveTeamButton = document.querySelector("#leaveTeamButton");

let assignments = loadAssignments();
let teamSession = loadTeamSession();

deadlineInput.min = new Date().toISOString().split("T")[0];

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (isTeamMember()) return;

  const formData = new FormData(form);
  assignments.push(createAssignment({
    title: formData.get("title"),
    course: formData.get("course"),
    deadline: formData.get("deadline"),
    reminderDays: formData.get("reminderDays"),
    notes: formData.get("notes"),
  }));

  form.reset();
  deadlineInput.min = new Date().toISOString().split("T")[0];
  await saveAndRender();
});

notificationButton.addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alertBox.textContent = "This browser does not support desktop notifications. Your dashboard reminders still work here.";
    return;
  }

  const permission = await Notification.requestPermission();
  alertBox.textContent = permission === "granted"
    ? "Browser alerts are enabled. Keep this page open to receive deadline reminders."
    : "Notifications were not enabled. You can still check reminders on this page.";
  checkForReminders();
});

clearCompletedButton.addEventListener("click", async () => {
  if (isTeamMember()) return;
  assignments = assignments.filter((assignment) => !assignment.submitted);
  await saveAndRender();
});

createTeamButton.addEventListener("click", createTeam);
copyJoinLinkButton.addEventListener("click", async () => {
  if (!joinTeamLinkInput.value) return;
  await navigator.clipboard.writeText(joinTeamLinkInput.value);
  copyJoinLinkButton.textContent = "Copied";
  setTimeout(() => {
    copyJoinLinkButton.textContent = "Copy";
  }, 1600);
});
syncNowButton.addEventListener("click", syncTeamNow);
leaveTeamButton.addEventListener("click", () => {
  localStorage.removeItem(TEAM_STORAGE_KEY);
  teamSession = null;
  updateTeamUi();
});

async function saveAndRender({ skipTeamPush = false } = {}) {
  saveAssignments(assignments);
  renderAssignments();
  checkForReminders();
  if (!skipTeamPush && isTeamAdmin()) {
    await pushTeamAssignments();
  }
}

function renderAssignments() {
  const sortedAssignments = [...assignments].sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  list.innerHTML = "";
  countLabel.textContent = assignments.length
    ? `${assignments.length} assignment${assignments.length === 1 ? "" : "s"} saved.`
    : "No assignments yet.";

  if (!sortedAssignments.length) {
    list.innerHTML = `<li class="muted">${isTeamMember() ? "Waiting for your teacher to add assignments." : "Add your first assignment to start tracking deadlines."}</li>`;
    alertBox.textContent = "";
    return;
  }

  sortedAssignments.forEach((assignment) => {
    const status = getAssignmentStatus(assignment);
    const item = document.createElement("li");
    item.className = `assignment-card ${status.className} ${assignment.submitted ? "submitted" : ""}`;
    item.innerHTML = `
      <div class="card-topline">
        <div>
          <h3 class="card-title">${escapeHtml(assignment.title)}</h3>
          <p class="muted">${escapeHtml(assignment.course)} · Due ${formatDate(assignment.deadline)}</p>
        </div>
        <span class="badge ${status.badgeClass}">${status.label}</span>
      </div>
      ${assignment.notes ? `<p>${escapeHtml(assignment.notes)}</p>` : ""}
      <p class="muted">Reminder set for ${assignment.reminderDays} days before the deadline.</p>
      <div class="card-actions">
        <button class="text-button" type="button" data-action="toggle" data-id="${assignment.id}" ${isTeamMember() ? "disabled" : ""}>
          ${assignment.submitted ? "Mark not submitted" : "Mark submitted"}
        </button>
        <button class="text-button danger" type="button" data-action="delete" data-id="${assignment.id}" ${isTeamMember() ? "disabled" : ""}>Delete</button>
      </div>
    `;
    list.appendChild(item);
  });
}

list.addEventListener("click", async (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button || isTeamMember()) return;

  const assignment = assignments.find((item) => item.id === button.dataset.id);
  if (!assignment) return;

  if (button.dataset.action === "toggle") {
    assignment.submitted = !assignment.submitted;
  }

  if (button.dataset.action === "delete") {
    assignments = assignments.filter((item) => item.id !== button.dataset.id);
  }

  await saveAndRender();
});

function getAssignmentStatus(assignment) {
  if (assignment.submitted) {
    return { label: "Submitted", badgeClass: "success", className: "submitted" };
  }

  const daysLeft = getDaysUntilDeadline(assignment.deadline);
  if (daysLeft < 0) {
    return { label: `${Math.abs(daysLeft)} day${Math.abs(daysLeft) === 1 ? "" : "s"} overdue`, badgeClass: "danger", className: "overdue" };
  }

  if (daysLeft <= assignment.reminderDays) {
    return { label: `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`, badgeClass: "warning", className: "due-soon" };
  }

  return { label: `${daysLeft} days left`, badgeClass: "", className: "" };
}

function checkForReminders() {
  const dueAssignments = assignments.filter((assignment) => {
    const daysLeft = getDaysUntilDeadline(assignment.deadline);
    return !assignment.submitted && daysLeft <= assignment.reminderDays && daysLeft >= 0;
  });

  alertBox.textContent = dueAssignments.length
    ? `Reminder: ${dueAssignments.length} assignment${dueAssignments.length === 1 ? "" : "s"} need attention before upload.`
    : "";

  if (!("Notification" in window) || Notification.permission !== "granted") return;

  dueAssignments.forEach((assignment) => {
    if (assignment.notified) return;
    const daysLeft = getDaysUntilDeadline(assignment.deadline);
    new Notification("Assignment deadline reminder", {
      body: `${assignment.title} is due in ${daysLeft} day${daysLeft === 1 ? "" : "s"}. Prepare and upload it soon.`,
    });
    assignment.notified = true;
  });

  saveAssignments(assignments);
}

function loadTeamSession() {
  const params = new URLSearchParams(window.location.search);
  const teamId = params.get("team");
  const adminToken = params.get("admin");
  if (teamId) {
    const session = { teamId, adminToken: adminToken || "", role: adminToken ? "admin" : "member" };
    localStorage.setItem(TEAM_STORAGE_KEY, JSON.stringify(session));
    window.history.replaceState({}, "", window.location.pathname);
    return session;
  }
  return JSON.parse(localStorage.getItem(TEAM_STORAGE_KEY) || "null");
}

function saveTeamSession(session) {
  teamSession = session;
  localStorage.setItem(TEAM_STORAGE_KEY, JSON.stringify(session));
  updateTeamUi();
}

function isTeamAdmin() {
  return teamSession?.role === "admin" && Boolean(teamSession.adminToken);
}

function isTeamMember() {
  return teamSession?.role === "member";
}

async function createTeam() {
  setTeamStatus("Creating team...");
  try {
    const response = await fetch("/api/team", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: teamNameInput.value }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.errors?.join(" ") || "Team creation failed.");

    saveTeamSession({
      teamId: result.team.id,
      adminToken: new URL(result.adminUrl).searchParams.get("admin"),
      role: "admin",
      joinUrl: result.joinUrl,
      name: result.team.name,
    });
    await pushTeamAssignments();
  } catch (error) {
    setTeamStatus(error.message, true);
  }
}

async function syncTeamNow() {
  if (!teamSession) {
    setTeamStatus("Create a team or open a teacher join link first.", true);
    return;
  }
  if (isTeamAdmin()) {
    await pushTeamAssignments();
    return;
  }
  await pullTeamAssignments();
}

async function pushTeamAssignments() {
  if (!isTeamAdmin()) return;
  setTeamStatus("Syncing admin assignments...");
  try {
    const response = await fetch(`/api/team-assignments?teamId=${encodeURIComponent(teamSession.teamId)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ adminToken: teamSession.adminToken, assignments }),
    });
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.errors?.join(" ") || "Team sync failed.");
    teamSession.joinUrl = `${window.location.origin}/?team=${teamSession.teamId}`;
    saveTeamSession(teamSession);
    setTeamStatus(`Admin team synced. Share the join link with students. Last update: ${formatSyncTime(result.team.updatedAt)}.`);
  } catch (error) {
    setTeamStatus(error.message, true);
  }
}

async function pullTeamAssignments() {
  if (!teamSession?.teamId) return;
  setTeamStatus("Loading team assignments...");
  try {
    const response = await fetch(`/api/team-assignments?teamId=${encodeURIComponent(teamSession.teamId)}`);
    const result = await response.json();
    if (!response.ok || !result.success) throw new Error(result.errors?.join(" ") || "Could not load team assignments.");

    assignments = result.team.assignments;
    saveAssignments(assignments);
    renderAssignments();
    checkForReminders();
    teamSession.name = result.team.name;
    saveTeamSession(teamSession);
    setTeamStatus(`Joined ${result.team.name}. Synced ${assignments.length} assignment${assignments.length === 1 ? "" : "s"}. Last update: ${formatSyncTime(result.team.updatedAt)}.`);
  } catch (error) {
    setTeamStatus(error.message, true);
  }
}

function updateTeamUi() {
  const connected = Boolean(teamSession?.teamId);
  const admin = isTeamAdmin();
  form.toggleAttribute("inert", isTeamMember());
  clearCompletedButton.disabled = isTeamMember();
  syncNowButton.disabled = !connected;
  leaveTeamButton.disabled = !connected;
  joinTeamLinkInput.value = connected ? `${window.location.origin}/?team=${teamSession.teamId}` : "";
  teamNameInput.value = teamSession?.name || teamNameInput.value;
  createTeamButton.textContent = admin ? "Admin team active" : "Create admin team";
  createTeamButton.disabled = connected;
  if (!connected) setTeamStatus("Create a class team as admin, or open a join link from your teacher.");
  if (admin) setTeamStatus("Admin mode: changes you make on this dashboard sync to everyone with the join link.");
  if (isTeamMember()) setTeamStatus("Student mode: assignments are synced from your teacher and are read-only here.");
}

function setTeamStatus(message, isError = false) {
  teamStatus.textContent = message;
  teamStatus.classList.toggle("error-text", isError);
}

function formatSyncTime(value) {
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

updateTeamUi();
renderAssignments();
checkForReminders();
if (isTeamMember()) pullTeamAssignments();
setInterval(checkForReminders, TEAM_SYNC_INTERVAL_MS);
setInterval(() => {
  if (isTeamMember()) pullTeamAssignments();
}, TEAM_SYNC_INTERVAL_MS);

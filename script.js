const {
  createAssignment,
  escapeHtml,
  formatDate,
  getDaysUntilDeadline,
  loadAssignments,
  saveAssignments,
} = window.AssignmentStore;

const form = document.querySelector("#assignmentForm");
const list = document.querySelector("#assignmentList");
const alertBox = document.querySelector("#alertBox");
const countLabel = document.querySelector("#assignmentCount");
const notificationButton = document.querySelector("#notificationButton");
const clearCompletedButton = document.querySelector("#clearCompleted");
const deadlineInput = document.querySelector("#deadline");
const importEndpointInput = document.querySelector("#importEndpoint");
const copyImportEndpointButton = document.querySelector("#copyImportEndpoint");

let assignments = loadAssignments();

deadlineInput.min = new Date().toISOString().split("T")[0];
importEndpointInput.value = `${window.location.origin}/api/import`;

form.addEventListener("submit", (event) => {
  event.preventDefault();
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
  saveAndRender();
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

clearCompletedButton.addEventListener("click", () => {
  assignments = assignments.filter((assignment) => !assignment.submitted);
  saveAndRender();
});

copyImportEndpointButton.addEventListener("click", async () => {
  await navigator.clipboard.writeText(importEndpointInput.value);
  copyImportEndpointButton.textContent = "Copied";
  setTimeout(() => {
    copyImportEndpointButton.textContent = "Copy";
  }, 1600);
});

function saveAndRender() {
  saveAssignments(assignments);
  renderAssignments();
  checkForReminders();
}

function renderAssignments() {
  const sortedAssignments = [...assignments].sort((a, b) => new Date(a.deadline) - new Date(b.deadline));
  list.innerHTML = "";
  countLabel.textContent = assignments.length
    ? `${assignments.length} assignment${assignments.length === 1 ? "" : "s"} saved.`
    : "No assignments yet.";

  if (!sortedAssignments.length) {
    list.innerHTML = `<li class="muted">Add your first assignment to start tracking deadlines.</li>`;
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
        <button class="text-button" type="button" data-action="toggle" data-id="${assignment.id}">
          ${assignment.submitted ? "Mark not submitted" : "Mark submitted"}
        </button>
        <button class="text-button danger" type="button" data-action="delete" data-id="${assignment.id}">Delete</button>
      </div>
    `;
    list.appendChild(item);
  });
}

list.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const assignment = assignments.find((item) => item.id === button.dataset.id);
  if (!assignment) return;

  if (button.dataset.action === "toggle") {
    assignment.submitted = !assignment.submitted;
  }

  if (button.dataset.action === "delete") {
    assignments = assignments.filter((item) => item.id !== button.dataset.id);
  }

  saveAndRender();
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

renderAssignments();
checkForReminders();
setInterval(checkForReminders, 60 * 1000);

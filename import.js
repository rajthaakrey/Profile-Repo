const {
  createAssignment,
  escapeHtml,
  formatDate,
  getDuplicateKey,
  getExistingAssignmentKeys,
  loadAssignments,
  saveAssignments,
} = window.AssignmentStore;

const { validateImportPayload } = window.AssignmentImportValidation;
const importSummary = document.querySelector("#importSummary");
const importState = document.querySelector("#importState");
const importForm = document.querySelector("#importForm");
const importList = document.querySelector("#importList");

let importedAssignments = [];
let existingKeys = new Set();

function decodeImportData() {
  const params = new URLSearchParams(window.location.search);
  const encodedData = params.get("data");
  if (!encodedData) return null;

  try {
    const base64 = encodedData.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded));
  } catch (error) {
    return { error: "Import data could not be decoded. Ask your importer to send the assignments again." };
  }
}

function renderNoData() {
  importSummary.textContent = "No import data found.";
  importState.textContent = "Open this page from a validated importer link returned by POST /api/import.";
}

function renderInvalid(errors) {
  importSummary.textContent = "Invalid data";
  importState.innerHTML = `Import failed validation:<ul>${errors.map((error) => `<li>${escapeHtml(error)}</li>`).join("")}</ul>`;
}

function renderPreview(assignments) {
  const existingAssignments = loadAssignments();
  existingKeys = getExistingAssignmentKeys(existingAssignments);
  importedAssignments = assignments;

  const duplicateCount = assignments.filter((assignment) => existingKeys.has(getDuplicateKey(assignment))).length;
  const newCount = assignments.length - duplicateCount;

  importSummary.textContent = `${assignments.length} assignment${assignments.length === 1 ? "" : "s"} detected · ${newCount} new · ${duplicateCount} already added`;
  importState.textContent = duplicateCount
    ? "Duplicate assignments are labeled Already added and left unchecked by default. Select one only if you intentionally want another copy."
    : "Import received. Choose the assignments you want to add.";
  importForm.hidden = false;
  importList.innerHTML = assignments.map((assignment, index) => {
    const duplicate = existingKeys.has(getDuplicateKey(assignment));
    return `
      <li class="assignment-card ${duplicate ? "submitted" : ""}">
        <label class="import-choice">
          <input type="checkbox" name="assignment" value="${index}" ${duplicate ? "" : "checked"} />
          <span>
            <strong>${escapeHtml(assignment.course)}</strong><br />
            ${escapeHtml(assignment.title)}<br />
            <span class="muted">Due: ${formatDate(assignment.deadline, { dateStyle: "medium" })}</span>
          </span>
          <span class="badge ${duplicate ? "warning" : "success"}">${duplicate ? "Already added" : "New"}</span>
        </label>
        ${assignment.notes ? `<p>${escapeHtml(assignment.notes)}</p>` : ""}
      </li>
    `;
  }).join("");
}

importForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const selectedIndexes = [...new FormData(importForm).getAll("assignment")].map(Number);

  if (!selectedIndexes.length) {
    importState.textContent = "No assignments selected. Choose at least one assignment to import, or cancel.";
    return;
  }

  const currentAssignments = loadAssignments();
  const currentKeys = getExistingAssignmentKeys(currentAssignments);
  const assignmentsToImport = selectedIndexes
    .map((index) => importedAssignments[index])
    .filter(Boolean)
    .filter((assignment) => !currentKeys.has(getDuplicateKey(assignment)) || existingKeys.has(getDuplicateKey(assignment)));

  const createdAssignments = assignmentsToImport.map((assignment) => createAssignment(assignment));
  saveAssignments([...currentAssignments, ...createdAssignments]);

  importForm.hidden = true;
  importSummary.textContent = "Successful import";
  importState.innerHTML = `${createdAssignments.length} assignment${createdAssignments.length === 1 ? "" : "s"} imported successfully.<br /><a class="secondary-button link-button inline-link" href="../index.html">Go to Dashboard</a>`;
});

const importData = decodeImportData();
if (!importData) {
  renderNoData();
} else if (importData.error) {
  renderInvalid([importData.error]);
} else {
  const result = validateImportPayload(importData);
  if (!result.success) {
    renderInvalid(result.errors);
  } else {
    renderPreview(result.assignments);
  }
}

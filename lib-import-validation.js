const MAX_ASSIGNMENTS = 50;
const MAX_TEXT_LENGTH = 200;
const MAX_NOTES_LENGTH = 1000;

function normalizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normalizeDeadline(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString().slice(0, 10);
}

function validateAssignment(rawAssignment, index) {
  const errors = [];
  if (!rawAssignment || typeof rawAssignment !== "object" || Array.isArray(rawAssignment)) {
    return { errors: [`assignments[${index}] must be an object.`] };
  }

  const title = normalizeText(rawAssignment.title);
  const course = normalizeText(rawAssignment.course);
  const notes = normalizeText(rawAssignment.notes || "");
  const deadline = normalizeDeadline(rawAssignment.deadline);

  if (!title) errors.push(`assignments[${index}].title is required.`);
  if (title.length > MAX_TEXT_LENGTH) errors.push(`assignments[${index}].title must be ${MAX_TEXT_LENGTH} characters or fewer.`);
  if (!course) errors.push(`assignments[${index}].course is required.`);
  if (course.length > MAX_TEXT_LENGTH) errors.push(`assignments[${index}].course must be ${MAX_TEXT_LENGTH} characters or fewer.`);
  if (!deadline) errors.push(`assignments[${index}].deadline must be a valid date or date-time string.`);
  if (notes.length > MAX_NOTES_LENGTH) errors.push(`assignments[${index}].notes must be ${MAX_NOTES_LENGTH} characters or fewer.`);

  if (errors.length) return { errors };

  return {
    assignment: {
      title,
      course,
      deadline,
      notes,
      reminderDays: 3,
    },
  };
}

function validateImportPayload(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { success: false, errors: ["Request body must be a JSON object."] };
  }

  if (!Array.isArray(body.assignments)) {
    return { success: false, errors: ["assignments must be an array."] };
  }

  if (!body.assignments.length) {
    return { success: false, errors: ["assignments must include at least one assignment."] };
  }

  if (body.assignments.length > MAX_ASSIGNMENTS) {
    return { success: false, errors: [`assignments cannot include more than ${MAX_ASSIGNMENTS} items.`] };
  }

  const assignments = [];
  const errors = [];

  body.assignments.forEach((rawAssignment, index) => {
    const result = validateAssignment(rawAssignment, index);
    if (result.errors) {
      errors.push(...result.errors);
      return;
    }
    assignments.push(result.assignment);
  });

  if (errors.length) return { success: false, errors };

  return { success: true, assignments };
}

if (typeof module !== "undefined") {
  module.exports = { validateImportPayload };
}

if (typeof window !== "undefined") {
  window.AssignmentImportValidation = { validateImportPayload };
}

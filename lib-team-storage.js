const TEAM_KEY_PREFIX = "assignment-team:";
const MAX_TEAM_ASSIGNMENTS = 100;

function getKvConfig() {
  return {
    url: process.env.KV_REST_API_URL,
    token: process.env.KV_REST_API_TOKEN,
  };
}

function requireKvConfig() {
  const config = getKvConfig();
  if (!config.url || !config.token) {
    const error = new Error("Team sync storage is not configured. Set KV_REST_API_URL and KV_REST_API_TOKEN in Vercel.");
    error.statusCode = 503;
    throw error;
  }
  return config;
}

async function kvRequest(command) {
  const { url, token } = requireKvConfig();
  const response = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify([command]),
  });

  if (!response.ok) {
    const error = new Error("Team sync storage request failed.");
    error.statusCode = 502;
    throw error;
  }

  const [result] = await response.json();
  if (result.error) {
    const error = new Error(result.error);
    error.statusCode = 502;
    throw error;
  }
  return result.result;
}

function getTeamKey(teamId) {
  return `${TEAM_KEY_PREFIX}${teamId}`;
}

function createId(byteLength = 12) {
  return require("crypto").randomBytes(byteLength).toString("base64url");
}

async function getTeam(teamId) {
  const value = await kvRequest(["GET", getTeamKey(teamId)]);
  return value ? JSON.parse(value) : null;
}

async function saveTeam(team) {
  await kvRequest(["SET", getTeamKey(team.id), JSON.stringify(team)]);
  return team;
}

function validateSyncedAssignments(assignments) {
  if (!Array.isArray(assignments)) return "assignments must be an array.";
  if (assignments.length > MAX_TEAM_ASSIGNMENTS) return `teams cannot sync more than ${MAX_TEAM_ASSIGNMENTS} assignments.`;

  for (const [index, assignment] of assignments.entries()) {
    if (!assignment || typeof assignment !== "object" || Array.isArray(assignment)) return `assignments[${index}] must be an object.`;
    if (typeof assignment.id !== "string" || !assignment.id.trim()) return `assignments[${index}].id is required.`;
    if (typeof assignment.title !== "string" || !assignment.title.trim()) return `assignments[${index}].title is required.`;
    if (typeof assignment.course !== "string" || !assignment.course.trim()) return `assignments[${index}].course is required.`;
    if (typeof assignment.deadline !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(assignment.deadline)) return `assignments[${index}].deadline must use YYYY-MM-DD.`;
  }

  return null;
}

function publicTeam(team) {
  return {
    id: team.id,
    name: team.name,
    assignments: team.assignments,
    updatedAt: team.updatedAt,
  };
}

module.exports = {
  createId,
  getTeam,
  publicTeam,
  saveTeam,
  validateSyncedAssignments,
};

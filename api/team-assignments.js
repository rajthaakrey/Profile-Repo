const { getTeam, publicTeam, saveTeam, validateSyncedAssignments } = require("../lib-team-storage");

function sendJson(response, statusCode, payload) {
  response.status(statusCode).json(payload);
}

module.exports = async function handler(request, response) {
  response.setHeader("Content-Type", "application/json");
  const teamId = typeof request.query?.teamId === "string" ? request.query.teamId : "";

  if (!teamId) {
    sendJson(response, 400, { success: false, errors: ["teamId is required."] });
    return;
  }

  try {
    const team = await getTeam(teamId);
    if (!team) {
      sendJson(response, 404, { success: false, errors: ["Team not found."] });
      return;
    }

    if (request.method === "GET") {
      sendJson(response, 200, { success: true, team: publicTeam(team) });
      return;
    }

    if (request.method !== "PUT") {
      response.setHeader("Allow", "GET, PUT");
      sendJson(response, 405, { success: false, errors: ["Only GET and PUT requests are supported."] });
      return;
    }

    if (request.body?.adminToken !== team.adminToken) {
      sendJson(response, 403, { success: false, errors: ["Only the team admin can update synced assignments."] });
      return;
    }

    const validationError = validateSyncedAssignments(request.body.assignments);
    if (validationError) {
      sendJson(response, 400, { success: false, errors: [validationError] });
      return;
    }

    team.assignments = request.body.assignments;
    team.updatedAt = new Date().toISOString();
    await saveTeam(team);
    sendJson(response, 200, { success: true, team: publicTeam(team) });
  } catch (error) {
    sendJson(response, error.statusCode || 500, { success: false, errors: [error.message] });
  }
};

const { createId, publicTeam, saveTeam } = require("../lib-team-storage");

function sendJson(response, statusCode, payload) {
  response.status(statusCode).json(payload);
}

module.exports = async function handler(request, response) {
  response.setHeader("Content-Type", "application/json");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    sendJson(response, 405, { success: false, errors: ["Only POST requests are supported."] });
    return;
  }

  try {
    const name = typeof request.body?.name === "string" && request.body.name.trim()
      ? request.body.name.trim().slice(0, 80)
      : "Assignment Team";
    const now = new Date().toISOString();
    const team = {
      id: createId(),
      adminToken: createId(24),
      name,
      assignments: [],
      createdAt: now,
      updatedAt: now,
    };

    await saveTeam(team);
    const host = request.headers["x-forwarded-host"] || request.headers.host || "";
    const protocol = request.headers["x-forwarded-proto"] || "https";
    const baseUrl = host ? `${protocol}://${host}` : "";

    sendJson(response, 201, {
      success: true,
      team: publicTeam(team),
      adminUrl: `${baseUrl}/?team=${team.id}&admin=${team.adminToken}`,
      joinUrl: `${baseUrl}/?team=${team.id}`,
    });
  } catch (error) {
    sendJson(response, error.statusCode || 500, { success: false, errors: [error.message] });
  }
};

const { validateImportPayload } = require("../lib-import-validation");

const MAX_PAYLOAD_BYTES = 50 * 1024;

function handler(request, response) {
  response.setHeader("Content-Type", "application/json");

  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    response.status(405).json({ success: false, errors: ["Only POST requests are supported."] });
    return;
  }

  const contentLength = Number(request.headers["content-length"] || 0);
  if (contentLength > MAX_PAYLOAD_BYTES) {
    response.status(413).json({ success: false, errors: ["Import payload is too large. Keep requests under 50kb."] });
    return;
  }

  const result = validateImportPayload(request.body);
  if (!result.success) {
    response.status(400).json(result);
    return;
  }

  const encoded = Buffer.from(JSON.stringify({ assignments: result.assignments })).toString("base64url");
  const host = request.headers["x-forwarded-host"] || request.headers.host || "";
  const protocol = request.headers["x-forwarded-proto"] || "https";
  const importUrl = host ? `${protocol}://${host}/import?data=${encoded}` : `/import?data=${encoded}`;

  response.status(200).json({
    success: true,
    assignments: result.assignments,
    importUrl,
  });
}

module.exports = handler;
module.exports.config = {
  api: {
    bodyParser: {
      sizeLimit: "50kb",
    },
  },
};

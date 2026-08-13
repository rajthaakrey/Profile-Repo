const { handlers, error } = require("../../lib-classroom-app");
module.exports = (req, res) => (req.method === "PATCH" ? handlers.patchMe(req, res) : handlers.authMe(req, res)).catch((err) => error(res, err));

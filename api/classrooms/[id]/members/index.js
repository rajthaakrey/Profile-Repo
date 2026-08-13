const { handlers, error } = require("../../../../lib-classroom-app");
module.exports = (req, res) => handlers.members(req, res, req.query.id).catch((err) => error(res, err));

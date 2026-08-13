const { handlers, error } = require("../../../../lib-classroom-app");
module.exports = (req, res) => handlers.members(req, res, req.query.id, req.query.userId).catch((err) => error(res, err));

const { handlers, error } = require("../../../../lib-classroom-app");
module.exports = (req, res) => handlers.invite(req, res, req.query.id, true).catch((err) => error(res, err));

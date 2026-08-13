const { handlers, error } = require("../../../../lib-classroom-app");
module.exports = (req, res) => handlers.invite(req, res, req.query.id, false).catch((err) => error(res, err));

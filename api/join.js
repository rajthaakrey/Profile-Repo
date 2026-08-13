const { handlers, error } = require("../lib-classroom-app");
module.exports = (req, res) => handlers.join(req, res, req.query.code).catch((err) => error(res, err));

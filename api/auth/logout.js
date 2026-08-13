const { handlers, error } = require("../../lib-classroom-app");
module.exports = (req, res) => handlers.authLogout(req, res).catch((err) => error(res, err));

const { handlers, error } = require("../../lib-classroom-app");
module.exports = (req, res) => handlers.authRegister(req, res).catch((err) => error(res, err));

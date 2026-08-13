const { handlers, error } = require("../../lib-classroom-app");
module.exports = (req, res) => handlers.classrooms(req, res).catch((err) => error(res, err));

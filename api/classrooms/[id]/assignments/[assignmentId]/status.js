const { handlers, error } = require("../../../../../lib-classroom-app");
module.exports = (req, res) => handlers.assignments(req, res, req.query.id, req.query.assignmentId, true).catch((err) => error(res, err));

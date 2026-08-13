const crypto = require("crypto");

const DB_KEY = "assignment-reminder-classroom-db";
const SESSION_COOKIE = "ar_session";
const ROLES = { ADMIN: "ADMIN", MEMBER: "MEMBER" };

function requiredEnv(name) {
  const value = process.env[name];
  if (!value) {
    const error = new Error(`${name} is required.`);
    error.statusCode = 503;
    throw error;
  }
  return value;
}

function authSecret() {
  return process.env.AUTH_SECRET || (process.env.NODE_ENV === "production" ? requiredEnv("AUTH_SECRET") : "dev-auth-secret-change-me");
}

function appUrl(request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/$/, "");
  const host = request.headers["x-forwarded-host"] || request.headers.host || "localhost:3000";
  const protocol = request.headers["x-forwarded-proto"] || (host.includes("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}

function now() {
  return new Date().toISOString();
}

function id(bytes = 12) {
  return crypto.randomBytes(bytes).toString("base64url");
}

function publicUser(user) {
  if (!user) return null;
  return { id: user.id, name: user.name, email: user.email, notificationSettings: user.notificationSettings };
}

function defaultDb() {
  return { users: [], classrooms: [], members: [], assignments: [], statuses: [] };
}

async function kv(command) {
  const url = requiredEnv("KV_REST_API_URL");
  const token = requiredEnv("KV_REST_API_TOKEN");
  const response = await fetch(`${url}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify([command]),
  });
  if (!response.ok) throw Object.assign(new Error("Database request failed."), { statusCode: 502 });
  const [result] = await response.json();
  if (result.error) throw Object.assign(new Error(result.error), { statusCode: 502 });
  return result.result;
}

async function loadDb() {
  const value = await kv(["GET", DB_KEY]);
  return value ? { ...defaultDb(), ...JSON.parse(value) } : defaultDb();
}

async function saveDb(db) {
  await kv(["SET", DB_KEY, JSON.stringify(db)]);
  return db;
}

function json(res, status, payload, headers = {}) {
  Object.entries(headers).forEach(([key, value]) => res.setHeader(key, value));
  res.status(status).json(payload);
}

function error(res, err) {
  json(res, err.statusCode || 500, { success: false, errors: [err.message || "Unexpected error."] });
}

function readCookie(req, name) {
  const cookie = req.headers.cookie || "";
  return cookie.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1) || "";
}

function sign(value) {
  return crypto.createHmac("sha256", authSecret()).update(value).digest("base64url");
}

function makeSession(userId) {
  const payload = Buffer.from(JSON.stringify({ userId, exp: Date.now() + 1000 * 60 * 60 * 24 * 14 })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function verifySession(token) {
  const [payload, signature] = String(token || "").split(".");
  if (!payload || !signature || sign(payload) !== signature) return null;
  const session = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  return session.exp > Date.now() ? session.userId : null;
}

function sessionCookie(token) {
  return `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=1209600${process.env.NODE_ENV === "production" ? "; Secure" : ""}`;
}

function clearCookie() {
  return `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
}

function hashPassword(password, salt = id(16)) {
  const hash = crypto.pbkdf2Sync(password, salt, 210000, 32, "sha256").toString("base64url");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt] = stored.split(":");
  return crypto.timingSafeEqual(Buffer.from(hashPassword(password, salt)), Buffer.from(stored));
}

function assertEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || ""));
}

function assertPassword(password) {
  return typeof password === "string" && password.length >= 8;
}

function requireUser(req, db) {
  const userId = verifySession(readCookie(req, SESSION_COOKIE));
  const user = db.users.find((item) => item.id === userId);
  if (!user) throw Object.assign(new Error("Authentication required."), { statusCode: 401 });
  return user;
}

function membership(db, classroomId, userId) {
  return db.members.find((item) => item.classroomId === classroomId && item.userId === userId);
}

function requireMember(db, classroomId, user) {
  const member = membership(db, classroomId, user.id);
  if (!member) throw Object.assign(new Error("You do not have access to this classroom."), { statusCode: 403 });
  return member;
}

function requireAdmin(db, classroomId, user) {
  const member = requireMember(db, classroomId, user);
  if (member.role !== ROLES.ADMIN) throw Object.assign(new Error("Admin permission required."), { statusCode: 403 });
  return member;
}

function uniqueJoinCode(db) {
  let code;
  do { code = id(5).replace(/[^A-Z0-9]/gi, "").slice(0, 8).toUpperCase(); } while (!code || db.classrooms.some((item) => item.joinCode === code));
  return code;
}

function classroomPayload(db, classroom, user) {
  const member = membership(db, classroom.id, user.id);
  const assignments = db.assignments.filter((item) => item.classroomId === classroom.id).map((assignment) => ({
    ...assignment,
    personalStatus: db.statuses.find((status) => status.assignmentId === assignment.id && status.userId === user.id) || { status: "PENDING", completedAt: null },
  }));
  return { ...classroom, role: member?.role, assignments, memberCount: db.members.filter((item) => item.classroomId === classroom.id).length };
}

function validateAssignment(body) {
  const title = String(body?.title || "").trim();
  const description = String(body?.description || body?.notes || "").trim();
  const dueDate = String(body?.dueDate || body?.deadline || "").trim();
  const priority = ["LOW", "NORMAL", "HIGH"].includes(body?.priority) ? body.priority : "NORMAL";
  if (!title) throw Object.assign(new Error("Assignment title is required."), { statusCode: 400 });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw Object.assign(new Error("Due date must use YYYY-MM-DD."), { statusCode: 400 });
  return { title: title.slice(0, 200), description: description.slice(0, 1000), dueDate, priority };
}

async function authRegister(req, res) {
  const db = await loadDb();
  const name = String(req.body?.name || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const { password, confirmPassword } = req.body || {};
  if (!name) throw Object.assign(new Error("Full name is required."), { statusCode: 400 });
  if (!assertEmail(email)) throw Object.assign(new Error("Valid email is required."), { statusCode: 400 });
  if (!assertPassword(password)) throw Object.assign(new Error("Password must be at least 8 characters."), { statusCode: 400 });
  if (password !== confirmPassword) throw Object.assign(new Error("Passwords do not match."), { statusCode: 400 });
  if (db.users.some((user) => user.email === email)) throw Object.assign(new Error("An account with this email already exists."), { statusCode: 409 });
  const user = { id: id(), name, email, passwordHash: hashPassword(password), notificationSettings: { assignmentReminders: true, dueTomorrow: true, dueToday: true, overdue: true }, createdAt: now(), updatedAt: now() };
  db.users.push(user);
  await saveDb(db);
  json(res, 201, { success: true, user: publicUser(user) }, { "Set-Cookie": sessionCookie(makeSession(user.id)) });
}

async function authLogin(req, res) {
  const db = await loadDb();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const user = db.users.find((item) => item.email === email);
  if (!user || !verifyPassword(String(req.body?.password || ""), user.passwordHash)) throw Object.assign(new Error("Invalid email or password."), { statusCode: 401 });
  json(res, 200, { success: true, user: publicUser(user) }, { "Set-Cookie": sessionCookie(makeSession(user.id)) });
}

async function authLogout(_req, res) { json(res, 200, { success: true }, { "Set-Cookie": clearCookie() }); }
async function authMe(req, res) { const db = await loadDb(); json(res, 200, { success: true, user: publicUser(requireUser(req, db)) }); }

async function patchMe(req, res) {
  const db = await loadDb(); const user = requireUser(req, db);
  const name = String(req.body?.name || "").trim(); if (!name) throw Object.assign(new Error("Full name is required."), { statusCode: 400 });
  user.name = name.slice(0, 100); user.notificationSettings = { ...user.notificationSettings, ...(req.body.notificationSettings || {}) }; user.updatedAt = now(); await saveDb(db);
  json(res, 200, { success: true, user: publicUser(user) });
}

async function patchPassword(req, res) {
  const db = await loadDb(); const user = requireUser(req, db);
  if (!verifyPassword(String(req.body?.currentPassword || ""), user.passwordHash)) throw Object.assign(new Error("Current password is incorrect."), { statusCode: 400 });
  if (!assertPassword(req.body?.newPassword)) throw Object.assign(new Error("New password must be at least 8 characters."), { statusCode: 400 });
  user.passwordHash = hashPassword(req.body.newPassword); user.updatedAt = now(); await saveDb(db); json(res, 200, { success: true });
}

async function classrooms(req, res) {
  const db = await loadDb(); const user = requireUser(req, db);
  if (req.method === "GET") {
    const items = db.members.filter((m) => m.userId === user.id).map((m) => classroomPayload(db, db.classrooms.find((c) => c.id === m.classroomId), user)).filter(Boolean);
    json(res, 200, { success: true, classrooms: items }); return;
  }
  if (req.method === "POST") {
    const name = String(req.body?.name || "").trim(); if (!name) throw Object.assign(new Error("Classroom name is required."), { statusCode: 400 });
    const classroom = { id: id(), name: name.slice(0, 100), createdBy: user.id, joinCode: uniqueJoinCode(db), createdAt: now(), updatedAt: now() };
    db.classrooms.push(classroom); db.members.push({ id: id(), classroomId: classroom.id, userId: user.id, role: ROLES.ADMIN, joinedAt: now() }); await saveDb(db);
    json(res, 201, { success: true, classroom: classroomPayload(db, classroom, user), inviteUrl: `${appUrl(req)}/join/${classroom.joinCode}` }); return;
  }
  json(res, 405, { success: false, errors: ["Method not allowed."] });
}

async function classroomById(req, res, classroomId) {
  const db = await loadDb(); const user = requireUser(req, db); const classroom = db.classrooms.find((c) => c.id === classroomId);
  if (!classroom) throw Object.assign(new Error("Classroom not found."), { statusCode: 404 }); requireMember(db, classroomId, user);
  if (req.method === "GET") { json(res, 200, { success: true, classroom: classroomPayload(db, classroom, user), inviteUrl: `${appUrl(req)}/join/${classroom.joinCode}` }); return; }
  if (req.method === "PATCH") { requireAdmin(db, classroomId, user); const name = String(req.body?.name || "").trim(); if (!name) throw Object.assign(new Error("Classroom name is required."), { statusCode: 400 }); classroom.name = name.slice(0, 100); classroom.updatedAt = now(); await saveDb(db); json(res, 200, { success: true, classroom: classroomPayload(db, classroom, user) }); return; }
  if (req.method === "DELETE") { requireAdmin(db, classroomId, user); db.classrooms = db.classrooms.filter((c) => c.id !== classroomId); db.members = db.members.filter((m) => m.classroomId !== classroomId); db.assignments = db.assignments.filter((a) => a.classroomId !== classroomId); db.statuses = db.statuses.filter((s) => s.classroomId !== classroomId); await saveDb(db); json(res, 200, { success: true }); return; }
  json(res, 405, { success: false, errors: ["Method not allowed."] });
}

async function invite(req, res, classroomId, regenerate = false) {
  const db = await loadDb(); const user = requireUser(req, db); const classroom = db.classrooms.find((c) => c.id === classroomId);
  if (!classroom) throw Object.assign(new Error("Classroom not found."), { statusCode: 404 }); requireAdmin(db, classroomId, user);
  if (req.method !== "POST") { json(res, 405, { success: false, errors: ["Only POST requests are supported."] }); return; }
  if (regenerate) { classroom.joinCode = uniqueJoinCode(db); classroom.updatedAt = now(); await saveDb(db); }
  json(res, 200, { success: true, joinCode: classroom.joinCode, inviteUrl: `${appUrl(req)}/join/${classroom.joinCode}` });
}

async function join(req, res, code) {
  const db = await loadDb(); const classroom = db.classrooms.find((c) => c.joinCode === code);
  if (!classroom) throw Object.assign(new Error("This invitation is invalid or has expired."), { statusCode: 404 });
  const creator = db.users.find((u) => u.id === classroom.createdBy);
  if (req.method === "GET") { const userId = verifySession(readCookie(req, SESSION_COOKIE)); const alreadyMember = userId ? Boolean(membership(db, classroom.id, userId)) : false; json(res, 200, { success: true, invitation: { code, classroomId: classroom.id, classroomName: classroom.name, createdBy: creator?.name || "Classroom admin", authenticated: Boolean(userId), alreadyMember } }); return; }
  if (req.method === "POST") { const user = requireUser(req, db); if (!membership(db, classroom.id, user.id)) { db.members.push({ id: id(), classroomId: classroom.id, userId: user.id, role: ROLES.MEMBER, joinedAt: now() }); await saveDb(db); } json(res, 200, { success: true, classroom: classroomPayload(db, classroom, user), alreadyMember: Boolean(membership(db, classroom.id, user.id)) }); return; }
  json(res, 405, { success: false, errors: ["Method not allowed."] });
}

async function members(req, res, classroomId, userId) {
  const db = await loadDb(); const user = requireUser(req, db); requireMember(db, classroomId, user);
  if (req.method === "GET") { const items = db.members.filter((m) => m.classroomId === classroomId).map((m) => ({ ...m, user: publicUser(db.users.find((u) => u.id === m.userId)) })); json(res, 200, { success: true, members: items }); return; }
  if (req.method === "DELETE" && userId) { requireAdmin(db, classroomId, user); const target = membership(db, classroomId, userId); if (!target) throw Object.assign(new Error("Member not found."), { statusCode: 404 }); if (target.role === ROLES.ADMIN) throw Object.assign(new Error("Cannot remove the classroom admin."), { statusCode: 400 }); db.members = db.members.filter((m) => !(m.classroomId === classroomId && m.userId === userId)); await saveDb(db); json(res, 200, { success: true }); return; }
  json(res, 405, { success: false, errors: ["Method not allowed."] });
}

async function leave(req, res, classroomId) { const db = await loadDb(); const user = requireUser(req, db); const member = requireMember(db, classroomId, user); if (member.role === ROLES.ADMIN) throw Object.assign(new Error("Admins must delete the classroom or transfer ownership before leaving."), { statusCode: 400 }); db.members = db.members.filter((m) => !(m.classroomId === classroomId && m.userId === user.id)); await saveDb(db); json(res, 200, { success: true }); }

async function assignments(req, res, classroomId, assignmentId, statusOnly = false) {
  const db = await loadDb(); const user = requireUser(req, db); const classroom = db.classrooms.find((c) => c.id === classroomId); if (!classroom) throw Object.assign(new Error("Classroom not found."), { statusCode: 404 }); requireMember(db, classroomId, user);
  if (statusOnly) { const assignment = db.assignments.find((a) => a.id === assignmentId && a.classroomId === classroomId); if (!assignment) throw Object.assign(new Error("Assignment not found."), { statusCode: 404 }); const completed = Boolean(req.body?.completed); let status = db.statuses.find((s) => s.assignmentId === assignmentId && s.userId === user.id); if (!status) { status = { id: id(), classroomId, assignmentId, userId: user.id, status: "PENDING", completedAt: null }; db.statuses.push(status); } status.status = completed ? "COMPLETED" : "PENDING"; status.completedAt = completed ? now() : null; await saveDb(db); json(res, 200, { success: true, status }); return; }
  if (req.method === "GET") { const list = db.assignments.filter((a) => a.classroomId === classroomId).map((a) => ({ ...a, personalStatus: db.statuses.find((s) => s.assignmentId === a.id && s.userId === user.id) || { status: "PENDING", completedAt: null } })); json(res, 200, { success: true, assignments: list }); return; }
  if (req.method === "POST") { requireAdmin(db, classroomId, user); const data = validateAssignment(req.body); const assignment = { id: id(), classroomId, ...data, createdBy: user.id, createdAt: now(), updatedAt: now() }; db.assignments.push(assignment); await saveDb(db); json(res, 201, { success: true, assignment }); return; }
  const assignment = db.assignments.find((a) => a.id === assignmentId && a.classroomId === classroomId); if (!assignment) throw Object.assign(new Error("Assignment not found."), { statusCode: 404 }); requireAdmin(db, classroomId, user);
  if (req.method === "PATCH") { Object.assign(assignment, validateAssignment({ ...assignment, ...req.body }), { updatedAt: now() }); await saveDb(db); json(res, 200, { success: true, assignment }); return; }
  if (req.method === "DELETE") { db.assignments = db.assignments.filter((a) => a.id !== assignmentId); db.statuses = db.statuses.filter((s) => s.assignmentId !== assignmentId); await saveDb(db); json(res, 200, { success: true }); return; }
  json(res, 405, { success: false, errors: ["Method not allowed."] });
}

module.exports = { error, handlers: { authRegister, authLogin, authLogout, authMe, patchMe, patchPassword, classrooms, classroomById, invite, join, members, leave, assignments }, _test: { defaultDb, hashPassword, verifyPassword, verifySession, makeSession } };

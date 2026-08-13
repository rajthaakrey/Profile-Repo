const { escapeHtml, getDaysUntilDeadline } = window.AssignmentStore;
const app = document.querySelector("#app");
const state = { user: null, classrooms: [], classroom: null, members: [], assignments: [], invite: null, message: "", error: "" };

const api = async (url, options = {}) => {
  const response = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json", ...(options.headers || {}) }, ...options });
  const data = await response.json();
  if (!response.ok || !data.success) throw new Error(data.errors?.join(" ") || "Request failed.");
  return data;
};
const body = (form) => JSON.stringify(Object.fromEntries(new FormData(form).entries()));
const setMsg = (message = "", error = "") => { state.message = message; state.error = error; render(); };
const go = (path) => { history.pushState({}, "", path); route(); };

async function boot() {
  try { state.user = (await api("/api/auth/me")).user; } catch { state.user = null; }
  route();
}

function shell(content) {
  app.innerHTML = `
    <header class="top-nav">
      <a class="brand" href="/">Assignment Reminder</a>
      <nav>
        ${state.user ? `<a href="/dashboard">Dashboard</a><a href="/account">Account</a><button id="logoutBtn" class="text-button">Logout</button>` : `<a href="/login">Login</a><a href="/register">Register</a>`}
      </nav>
      ${state.user ? `<div class="account-chip"><strong>${escapeHtml(state.user.name)}</strong><span>${escapeHtml(state.user.email)}</span></div>` : ""}
    </header>
    ${state.message ? `<div class="alert-box success-box">${escapeHtml(state.message)}</div>` : ""}
    ${state.error ? `<div class="alert-box">${escapeHtml(state.error)}</div>` : ""}
    ${content}
  `;
  document.querySelector("#logoutBtn")?.addEventListener("click", async () => { await api("/api/auth/logout", { method: "POST" }); state.user = null; go("/login"); });
}

function requireAuth() { if (!state.user) { go(`/login?next=${encodeURIComponent(location.pathname)}`); return false; } return true; }

async function route() {
  state.message = ""; state.error = "";
  const path = location.pathname.replace(/\/$/, "") || "/";
  if (path === "/") return state.user ? go("/dashboard") : renderHome();
  if (path === "/login") return renderLogin();
  if (path === "/register") return renderRegister();
  if (path === "/dashboard") return requireAuth() && renderDashboard();
  if (path === "/account") return requireAuth() && renderAccount();
  if (path.startsWith("/join/")) return renderJoin(path.split("/").pop());
  if (path.startsWith("/classrooms/")) return requireAuth() && renderClassroom(path.split("/").pop());
  shell(`<section class="panel"><h1>Not found</h1><button class="primary-button" onclick="go('/dashboard')">Go home</button></section>`);
}

function renderHome() { shell(`<section class="hero"><p class="eyebrow">Classroom planner</p><h1>Shared assignment deadlines for every class.</h1><p class="hero-copy">Register, create a classroom, invite students, and keep one shared assignment list backed by the database.</p><a class="hero-link" href="/register">Create account</a></section>`); }
function authForm(type) {
  const next = new URLSearchParams(location.search).get("next") || "/dashboard";
  shell(`<section class="panel"><h1>${type === "login" ? "Sign in" : "Create account"}</h1><form id="authForm" class="assignment-form">${type === "register" ? `<label>Full Name<input name="name" required /></label>` : ""}<label>Email<input name="email" type="email" required /></label><label>Password<input name="password" type="password" minlength="8" required /></label>${type === "register" ? `<label>Confirm Password<input name="confirmPassword" type="password" minlength="8" required /></label>` : ""}<button class="primary-button">${type === "login" ? "Sign in" : "Register"}</button></form></section>`);
  document.querySelector("#authForm").addEventListener("submit", async (event) => { event.preventDefault(); try { state.user = (await api(`/api/auth/${type}`, { method: "POST", body: body(event.target) })).user; go(next); } catch (err) { setMsg("", err.message); } });
}
const renderLogin = () => authForm("login");
const renderRegister = () => authForm("register");

async function renderDashboard() {
  shell(`<section class="hero"><p class="eyebrow">Dashboard</p><h1>Good day, ${escapeHtml(state.user.name)}</h1><p class="hero-copy">Create a classroom or open one you've joined.</p></section><section class="panel"><h2>Create Classroom</h2><form id="classroomForm" class="assignment-form"><label>Classroom name<input name="name" placeholder="SAGE" required /></label><button class="primary-button">Create Classroom</button></form></section><section class="panel"><h2>Your Classrooms</h2><div id="classroomList" class="assignment-list"><p class="muted">Loading classrooms...</p></div></section>`);
  document.querySelector("#classroomForm").addEventListener("submit", async (event) => { event.preventDefault(); try { const data = await api("/api/classrooms", { method: "POST", body: body(event.target) }); go(`/classrooms/${data.classroom.id}`); } catch (err) { setMsg("", err.message); } });
  try { state.classrooms = (await api("/api/classrooms")).classrooms; document.querySelector("#classroomList").innerHTML = state.classrooms.length ? state.classrooms.map((c) => `<article class="assignment-card"><div class="card-topline"><div><h3>${escapeHtml(c.name)}</h3><p class="muted">${c.role} · ${c.memberCount} members · ${c.assignments.length} assignments</p></div><button class="primary-button" data-open="${c.id}">Open Classroom</button></div></article>`).join("") : `<p class="muted">No classrooms yet.</p>`; document.querySelectorAll("[data-open]").forEach((b) => b.onclick = () => go(`/classrooms/${b.dataset.open}`)); } catch (err) { setMsg("", err.message); }
}

async function renderClassroom(id) {
  shell(`<section class="panel"><p class="muted">Loading classroom...</p></section>`);
  try { const data = await api(`/api/classrooms/${id}`); state.classroom = data.classroom; state.assignments = data.classroom.assignments; const admin = data.classroom.role === "ADMIN";
    shell(`<section class="hero"><p class="eyebrow">${data.classroom.role}</p><h1>${escapeHtml(data.classroom.name)}</h1><p class="hero-copy">Shared assignments are stored once in the classroom database. Your completion status is personal.</p></section><section class="panel"><div class="panel-heading"><h2>Invite Members</h2>${admin ? `<button id="regenInvite" class="secondary-button">Regenerate Invite</button>` : ""}</div><label>Join Link<div class="copy-row"><input id="inviteLink" readonly value="${escapeHtml(data.inviteUrl)}" /><button id="copyInvite" class="secondary-button">Copy</button></div></label></section>${admin ? assignmentForm() : ""}<section class="panel"><h2>Assignments</h2><ul id="assignmentList" class="assignment-list">${renderAssignments(state.assignments, admin)}</ul></section><section class="panel"><div class="panel-heading"><h2>Members</h2><button id="refreshMembers" class="secondary-button">Refresh Members</button></div><div id="memberList" class="assignment-list">Loading...</div></section><section class="panel"><h2>Settings</h2>${admin ? `<form id="renameForm" class="assignment-form"><label>Classroom name<input name="name" value="${escapeHtml(data.classroom.name)}" /></label><button class="secondary-button">Rename Classroom</button></form><button id="deleteClassroom" class="text-button danger">Delete Classroom</button>` : `<button id="leaveClassroom" class="text-button danger">Leave Classroom</button>`}</section>`);
    document.querySelector("#copyInvite").onclick = async () => navigator.clipboard.writeText(document.querySelector("#inviteLink").value);
    document.querySelector("#regenInvite")?.addEventListener("click", async () => { const r = await api(`/api/classrooms/${id}/invite/regenerate`, { method: "POST" }); document.querySelector("#inviteLink").value = r.inviteUrl; setMsg("New invite link generated."); });
    document.querySelector("#assignmentForm")?.addEventListener("submit", async (e) => { e.preventDefault(); try { await api(`/api/classrooms/${id}/assignments`, { method: "POST", body: body(e.target) }); renderClassroom(id); } catch (err) { setMsg("", err.message); } });
    document.querySelector("#renameForm")?.addEventListener("submit", async (e) => { e.preventDefault(); await api(`/api/classrooms/${id}`, { method: "PATCH", body: body(e.target) }); renderClassroom(id); });
    document.querySelector("#deleteClassroom")?.addEventListener("click", async () => { if (confirm("Delete this classroom?")) { await api(`/api/classrooms/${id}`, { method: "DELETE" }); go("/dashboard"); } });
    document.querySelector("#leaveClassroom")?.addEventListener("click", async () => { if (confirm("Leave this classroom?")) { await api(`/api/classrooms/${id}/leave`, { method: "POST" }); go("/dashboard"); } });
    bindAssignmentButtons(id); loadMembers(id, admin);
  } catch (err) { shell(`<section class="panel"><h1>Access denied</h1><p>${escapeHtml(err.message)}</p><button class="primary-button" onclick="go('/dashboard')">Dashboard</button></section>`); }
}
function assignmentForm(){ return `<section class="panel"><h2>Add Assignment</h2><form id="assignmentForm" class="assignment-form"><label>Title<input name="title" required /></label><label>Description<textarea name="description"></textarea></label><div class="form-grid"><label>Due date<input name="dueDate" type="date" required /></label><label>Priority<select name="priority"><option>NORMAL</option><option>HIGH</option><option>LOW</option></select></label></div><button class="primary-button">Create Assignment</button></form></section>`; }
function renderAssignments(items, admin) { return items.length ? items.map((a) => { const days = getDaysUntilDeadline(a.dueDate); const done = a.personalStatus?.status === "COMPLETED"; return `<li class="assignment-card ${days < 0 ? "overdue" : days <= 3 ? "due-soon" : ""}"><div class="card-topline"><div><h3>${escapeHtml(a.title)}</h3><p class="muted">Due ${escapeHtml(a.dueDate)} · ${days < 0 ? "Overdue" : `${days} days left`} · ${a.priority}</p></div><span class="badge ${done ? "success" : ""}">${done ? "Completed by you" : "Pending"}</span></div><p>${escapeHtml(a.description)}</p><div class="card-actions"><button class="text-button" data-status="${a.id}" data-completed="${done ? "false" : "true"}">${done ? "Mark pending" : "Mark completed"}</button>${admin ? `<button class="text-button danger" data-delete="${a.id}">Delete</button>` : ""}</div></li>`; }).join("") : `<li class="muted">No assignments yet.</li>`; }
function bindAssignmentButtons(id){ document.querySelectorAll("[data-status]").forEach((b) => b.onclick = async () => { await api(`/api/classrooms/${id}/assignments/${b.dataset.status}/status`, { method: "PATCH", body: JSON.stringify({ completed: b.dataset.completed === "true" }) }); renderClassroom(id); }); document.querySelectorAll("[data-delete]").forEach((b) => b.onclick = async () => { if (confirm("Delete assignment?")) { await api(`/api/classrooms/${id}/assignments/${b.dataset.delete}`, { method: "DELETE" }); renderClassroom(id); } }); }
async function loadMembers(id, admin){ const data = await api(`/api/classrooms/${id}/members`); document.querySelector("#memberList").innerHTML = data.members.map((m) => `<article class="assignment-card"><div class="card-topline"><div><strong>${escapeHtml(m.user.name)}</strong><p class="muted">${escapeHtml(m.user.email)}</p></div><span class="badge">${m.role}</span>${admin && m.role !== "ADMIN" ? `<button class="text-button danger" data-remove="${m.userId}">Remove</button>` : ""}</div></article>`).join(""); document.querySelectorAll("[data-remove]").forEach((b) => b.onclick = async () => { if (confirm("Remove this member?")) { await api(`/api/classrooms/${id}/members/${b.dataset.remove}`, { method: "DELETE" }); loadMembers(id, admin); } }); document.querySelector("#refreshMembers").onclick = () => loadMembers(id, admin); }
async function renderJoin(code) { try { const data = await api(`/api/join?code=${encodeURIComponent(code)}`); const invite = data.invitation; shell(`<section class="hero"><p class="eyebrow">Classroom invitation</p><h1>Join ${escapeHtml(invite.classroomName)}?</h1><p class="hero-copy">Created by ${escapeHtml(invite.createdBy)}</p></section><section class="panel">${!state.user ? `<p>You need an account to join this Classroom.</p><button class="primary-button" id="reg">Create Account</button><button class="secondary-button" id="log">Sign In</button>` : invite.alreadyMember ? `<p>You're already a member of this Classroom.</p><button class="primary-button" id="openClass">Open Classroom</button>` : `<button id="joinClass" class="primary-button">Join Classroom</button>`}</section>`); document.querySelector("#reg")?.addEventListener("click", () => go(`/register?next=${encodeURIComponent(location.pathname)}`)); document.querySelector("#log")?.addEventListener("click", () => go(`/login?next=${encodeURIComponent(location.pathname)}`)); document.querySelector("#openClass")?.addEventListener("click", () => go(`/classrooms/${invite.classroomId}`)); document.querySelector("#joinClass")?.addEventListener("click", async () => { await api(`/api/join?code=${encodeURIComponent(code)}`, { method: "POST" }); go(`/classrooms/${invite.classroomId}`); }); } catch (err) { shell(`<section class="panel"><h1>Invalid invitation</h1><p>${escapeHtml(err.message)}</p></section>`); } }
async function renderAccount(){ shell(`<section class="hero"><h1>Account</h1><p class="hero-copy">${escapeHtml(state.user.email)}</p></section><section class="panel"><h2>Profile</h2><form id="profileForm" class="assignment-form"><label>Full Name<input name="name" value="${escapeHtml(state.user.name)}" required /></label><label><input type="checkbox" name="assignmentReminders" ${state.user.notificationSettings.assignmentReminders ? "checked" : ""}/> Assignment reminders</label><button class="primary-button">Save profile</button></form></section><section class="panel"><h2>Security</h2><form id="passwordForm" class="assignment-form"><label>Current password<input name="currentPassword" type="password" required /></label><label>New password<input name="newPassword" type="password" minlength="8" required /></label><button class="secondary-button">Change Password</button></form></section>`); document.querySelector("#profileForm").onsubmit = async (e) => { e.preventDefault(); const f = new FormData(e.target); state.user = (await api("/api/auth/me", { method: "PATCH", body: JSON.stringify({ name: f.get("name"), notificationSettings: { assignmentReminders: Boolean(f.get("assignmentReminders")) } }) })).user; setMsg("Profile saved."); }; document.querySelector("#passwordForm").onsubmit = async (e) => { e.preventDefault(); await api("/api/auth/password", { method: "PATCH", body: body(e.target) }); setMsg("Password updated."); }; }
window.addEventListener("popstate", route); boot();

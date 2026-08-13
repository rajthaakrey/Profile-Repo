const assert = require('assert');
const app = require('./lib-classroom-app');
const store = new Map();
process.env.KV_REST_API_URL = 'https://kv.example';
process.env.KV_REST_API_TOKEN = 'token';
process.env.AUTH_SECRET = 'test-secret';
process.env.APP_URL = 'https://app.test';
global.fetch = async (_url, options) => {
  const [[command, key, value]] = JSON.parse(options.body);
  if (command === 'GET') return { ok: true, json: async () => [{ result: store.get(key) || null }] };
  if (command === 'SET') { store.set(key, value); return { ok: true, json: async () => [{ result: 'OK' }] }; }
  return { ok: false, json: async () => [{ error: 'bad' }] };
};
function call(handler, { method='GET', body={}, query={}, cookie='' } = {}) {
  return new Promise((resolve) => {
    const res = { headers:{}, statusCode:200, setHeader(k,v){this.headers[k]=v}, status(c){this.statusCode=c;return this}, json(p){resolve({status:this.statusCode, headers:this.headers, body:p})} };
    Promise.resolve(handler({ method, body, query, headers:{ host:'app.test', cookie } }, res)).catch((err) => app.error(res, err));
  });
}
const cookie = (res) => res.headers['Set-Cookie'].split(';')[0];
(async () => {
  const { handlers } = app;
  const admin = await call(handlers.authRegister, { method:'POST', body:{ name:'Raj', email:'raj@example.com', password:'password123', confirmPassword:'password123' } });
  assert.equal(admin.status, 201); assert(admin.body.user.id); const adminCookie = cookie(admin);
  const dup = await call(handlers.authRegister, { method:'POST', body:{ name:'Raj', email:'raj@example.com', password:'password123', confirmPassword:'password123' } });
  assert.equal(dup.status, 409);
  const cls = await call(handlers.classrooms, { method:'POST', cookie: adminCookie, body:{ name:'SAGE' } });
  assert.equal(cls.status, 201); assert.equal(cls.body.classroom.role, 'ADMIN'); const classroomId = cls.body.classroom.id; const oldInvite = cls.body.inviteUrl.split('/').pop();
  const invite = await call(handlers.join, { method:'GET', query:{}, body:{}, cookie:'', }); // ignored not used
  const student = await call(handlers.authRegister, { method:'POST', body:{ name:'Alex', email:'alex@example.com', password:'password123', confirmPassword:'password123' } });
  const studentCookie = cookie(student);
  const joined = await call((req,res)=>handlers.join(req,res,oldInvite), { method:'POST', cookie: studentCookie });
  assert.equal(joined.status, 200); assert.equal(joined.body.classroom.role, 'MEMBER');
  const joinedAgain = await call((req,res)=>handlers.join(req,res,oldInvite), { method:'POST', cookie: studentCookie });
  assert.equal(joinedAgain.status, 200);
  const members = await call((req,res)=>handlers.members(req,res,classroomId), { method:'GET', cookie: adminCookie });
  assert.equal(members.body.members.length, 2);
  const forbidden = await call((req,res)=>handlers.assignments(req,res,classroomId), { method:'POST', cookie: studentCookie, body:{ title:'Hack', dueDate:'2026-08-23' } });
  assert.equal(forbidden.status, 403);
  const assignment = await call((req,res)=>handlers.assignments(req,res,classroomId), { method:'POST', cookie: adminCookie, body:{ title:'Database Assignment', description:'Read chapters', dueDate:'2026-08-23' } });
  assert.equal(assignment.status, 201); const assignmentId = assignment.body.assignment.id;
  const visible = await call((req,res)=>handlers.assignments(req,res,classroomId), { method:'GET', cookie: studentCookie });
  assert.equal(visible.body.assignments[0].title, 'Database Assignment');
  const status = await call((req,res)=>handlers.assignments(req,res,classroomId,assignmentId,true), { method:'PATCH', cookie: studentCookie, body:{ completed:true } });
  assert.equal(status.body.status.status, 'COMPLETED');
  const regen = await call((req,res)=>handlers.invite(req,res,classroomId,true), { method:'POST', cookie: adminCookie });
  assert.notEqual(regen.body.joinCode, oldInvite);
  const old = await call((req,res)=>handlers.join(req,res,oldInvite), { method:'GET' });
  assert.equal(old.status, 404);
  const meAnon = await call(handlers.authMe);
  assert.equal(meAnon.status, 401);
  console.log('tests passed');
})();

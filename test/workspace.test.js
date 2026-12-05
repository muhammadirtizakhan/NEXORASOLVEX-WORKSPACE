import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { once } from 'node:events';
import test from 'node:test';
import { createApp } from '../server/app.js';
import { db } from '../server/core.js';
import { attendanceDay } from '../server/attendance.js';
import { runCalendarReminders } from '../server/calendar.js';
import { runReminders } from '../server/operations.js';
import { removeAbandonedUploads } from '../server/storage.js';
import { normalizeProgress } from '../server/projects.js';

test('status and completion percentage agree', () => {
  assert.deepEqual(normalizeProgress('DONE', 18), { status: 'DONE', progress: 100 });
  assert.deepEqual(normalizeProgress('TODO', 68), { status: 'TODO', progress: 0 });
  assert.deepEqual(normalizeProgress('IN_PROGRESS', 65), { status: 'IN_PROGRESS', progress: 65 });
  assert.deepEqual(normalizeProgress('IN_PROGRESS', 100), { status: 'DONE', progress: 100 });
});

test('attendance changes day at midnight in Pakistan', () => {
  assert.equal(attendanceDay(new Date('2026-12-04T18:59:59Z')), '2026-12-04');
  assert.equal(attendanceDay(new Date('2026-12-04T19:00:00Z')), '2026-12-05');
});

test('PostgreSQL workspace workflows and authorization', { skip: process.env.RUN_WORKSPACE_INTEGRATION !== '1' }, async t => {
  assert.equal(await db.user.count(), 0, 'Use a disposable, migrated database with an empty user table.');
  const config = {
    APP_URL: 'http://localhost:5173', CLERK_SECRET_KEY: 'sk_test_fixture',
    VITE_CLERK_PUBLISHABLE_KEY: 'pk_test_' + Buffer.from('fixture.clerk.accounts.dev$').toString('base64'),
    SUPABASE_URL: 'https://fixture.supabase.co', SUPABASE_SECRET_KEY: 'fixture', SUPABASE_BUCKET: 'work-files',
    EMAIL_PROVIDER: process.env.TEST_EMAIL_PROVIDER || 'resend',
    BREVO_API_KEY: 'fixture', RESEND_API_KEY: 'fixture', MAIL_FROM: 'workspace@example.test', INVITE_HOURS: 72, UPLOAD_MAX_FILES: 3,
    UPLOAD_MAX_MB: 10, mimeTypes: ['text/plain', 'image/png'],
  };
  const stored = new Map();
  const emailRequests = [];
  const realFetch = globalThis.fetch;
  t.mock.method(globalThis, 'fetch', async (resource, init) => {
    const url = new URL(resource instanceof Request ? resource.url : resource);
    if (url.hostname === 'api.resend.com' || url.hostname === 'api.brevo.com') {
      const message = JSON.parse(init.body);
      emailRequests.push({ text: message.text ?? message.textContent });
      return Response.json({ id: 'accepted-message' });
    }
    if (url.hostname === 'fixture.supabase.co') {
      const method = init?.method || resource.method || 'GET';
      if (url.pathname.startsWith('/storage/v1/object/upload/sign/')) {
        const path = url.pathname.replace('/storage/v1', '');
        return Response.json({ url: path + '?token=test' });
      }
      if (url.pathname.startsWith('/storage/v1/object/sign/')) {
        return Response.json({ signedURL: url.pathname.replace('/storage/v1', '') + '?token=test-download' });
      }
      const path = url.pathname.replace('/storage/v1/object/', '').replace(/^authenticated\//, '');
      if (method === 'POST') {
        stored.set(path, init.body);
        return Response.json({ Key: path });
      }
      if (method === 'DELETE') {
        for (const prefix of JSON.parse(init.body).prefixes) stored.delete(path + '/' + prefix);
        return Response.json([]);
      }
      if (method === 'GET' && stored.has(path)) return new Response(stored.get(path));
      return Response.json({ message: 'Object missing' }, { status: 404 });
    }
    return realFetch(resource, init);
  });
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  function sessionToken(subject, origin = config.APP_URL) {
    const now = Math.floor(Date.now() / 1000);
    const claims = {
      sub: subject, sid: 'sess_fixture', iss: 'https://fixture.clerk.accounts.dev', azp: origin,
      iat: now, nbf: now - 1, exp: now + 90, v: 2, sts: 'active',
    };
    const data = encode({ alg: 'RS256', typ: 'JWT', kid: 'fixture', cat: 'cl_B7d4PD111AAA' }) + '.' + encode(claims);
    return data + '.' + sign('RSA-SHA256', Buffer.from(data), privateKey).toString('base64url');
  }
  const app = createApp(config, {
    jwtKey: publicKey.export({ type: 'spki', format: 'pem' }),
    async readIdentity(id) {
      return { id, firstName: id, primaryEmailAddressId: 'email', emailAddresses: [
        { id: 'email', emailAddress: id + '@example.test', verification: { status: id === 'unverified' ? 'unverified' : 'verified' } },
      ] };
    },
  });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => { server.close(); await db.$disconnect(); });
  const base = 'http://127.0.0.1:' + server.address().port;
  async function call(path, actor, method = 'GET', body, expected = 200) {
    const headers = actor ? { Authorization: 'Bearer ' + sessionToken(actor) } : {};
    const isForm = body instanceof FormData;
    if (body && !isForm) headers['Content-Type'] = 'application/json';
    const response = await fetch(base + '/api' + path, { method, headers, body: isForm ? body : body && JSON.stringify(body) });
    assert.equal(response.status, expected, method + ' ' + path + ': ' + (response.ok ? '' : await response.clone().text()));
    return response.headers.get('content-type')?.includes('json') ? response.json() : response.text();
  }

  const first = await db.user.create({ data: { clerkId: 'first', email: 'first@example.test', name: 'First Admin', role: 'ADMIN' } });
  await call('/workspace', null, 'GET', undefined, 401);
  for (const badToken of ['invalid-token', sessionToken('first', 'https://untrusted.example.test')]) {
    const response = await fetch(base + '/api/workspace', { headers: { Authorization: 'Bearer ' + badToken } });
    assert.equal(response.status, 401);
  }
  await call('/workspace', 'outsider', 'GET', undefined, 403);
  await call('/people/' + first.id, 'first', 'PATCH', { role: 'EMPLOYEE', confirmed: true }, 403);
  await call('/invitations', 'first', 'POST', { email: 'second@example.test', role: 'ADMIN' }, 400);

  async function issue(email, role) {
    const invite = await call('/invitations', 'first', 'POST', { email, role, confirmed: true }, 201);
    assert.ok(invite.sentAt);
    assert.equal(invite.tokenHash, undefined);
    return { invite, token: emailRequests.at(-1).text.split('#').at(-1) };
  }
  const { token } = await issue('employee@example.test', 'EMPLOYEE');
  await call('/accept-invitation', 'outsider', 'POST', { token }, 403);
  await call('/accept-invitation', 'unverified', 'POST', { token }, 403);
  const employee = await call('/accept-invitation', 'employee', 'POST', { token });
  assert.equal(employee.role, 'EMPLOYEE');
  await call('/accept-invitation', 'employee', 'POST', { token }, 409);

  const extra = await issue('second@example.test', 'ADMIN');
  const second = await call('/accept-invitation', 'second', 'POST', { token: extra.token });
  assert.equal(second.role, 'ADMIN');
  await call('/people/' + second.id, 'first', 'PATCH', { role: 'EMPLOYEE' }, 400);
  await call('/people/' + employee.id, 'employee', 'PATCH', { role: 'ADMIN', confirmed: true }, 403);
  await call('/people/' + employee.id, 'first', 'PATCH', { role: 'ADMIN', confirmed: true });
  assert.equal((await call('/workspace', 'employee')).user.role, 'ADMIN');
  await call('/people/' + employee.id, 'first', 'PATCH', { role: 'EMPLOYEE', confirmed: true });
  const revoked = await issue('revoked@example.test', 'EMPLOYEE');
  await call('/invitations/' + revoked.invite.id + '/revoke', 'first', 'PATCH', {});
  await call('/accept-invitation', 'revoked', 'POST', { token: revoked.token }, 409);
  const expiredToken = 'a'.repeat(64);
  await db.invitation.create({ data: {
    email: 'expired@example.test', role: 'EMPLOYEE', createdBy: first.id, expiresAt: new Date(0),
    tokenHash: createHash('sha256').update(expiredToken).digest('hex'),
  } });
  await call('/accept-invitation', 'expired', 'POST', { token: expiredToken }, 409);

  const stranger = await db.user.create({ data: { clerkId: 'stranger', email: 'stranger@example.test', name: 'Other Employee', role: 'EMPLOYEE' } });
  const personal = await call('/attendance/me', 'employee');
  const checkInPath = '/attendance/me';
  assert.equal(personal.todayRecord, null);
  assert.deepEqual(personal.records, []);
  assert.equal(await db.attendance.count(), 0);
  await call('/attendance/team', 'employee', 'GET', undefined, 403);
  await call(checkInPath, 'first', 'POST', { date: personal.today }, 403);
  await call(checkInPath, 'employee', 'POST', { date: '2020-01-01' }, 409);
  await call(checkInPath, 'employee', 'POST', { date: personal.today, userId: stranger.id }, 400);
  const firstChecks = await Promise.all(Array.from({ length: 3 }, () =>
    call(checkInPath, 'employee', 'POST', { date: personal.today })));
  assert.deepEqual(firstChecks[0], firstChecks[1]);
  assert.deepEqual(firstChecks[0], firstChecks[2]);
  assert.equal(await db.attendance.count(), 1);
  assert.equal((await call(checkInPath, 'employee')).total, 1);
  assert.deepEqual((await call(checkInPath, 'stranger')).records, []);
  const sheet = await call('/attendance/team?date=' + personal.today, 'first');
  const checked = sheet.rows.find(row => row.id === employee.id);
  assert.equal(checked.markedAt, firstChecks[0].markedAt);
  assert.equal(checked.monthTotal, 1);
  assert.equal(checked.total, 1);
  assert.equal(sheet.rows.find(row => row.id === stranger.id).markedAt, null);
  assert.equal(sheet.rows.some(row => row.id === first.id), false);
  const attendanceHistory = await call('/attendance/team?date=2020-01-01', 'first');
  assert.equal(attendanceHistory.rows.find(row => row.id === employee.id).monthTotal, 0);
  await call('/attendance/team?date=2099-01-01', 'first', 'GET', undefined, 400);
  const profile = await call('/profile', 'employee', 'PATCH', { name: 'Updated Employee', phone: '+92 300 1234567', location: ' Lahore ', bio: 'Working on launch.' });
  assert.equal(profile.phone, '+92 300 1234567');
  assert.equal((await call('/workspace', 'employee')).user.name, 'Updated Employee');
  assert.equal((await call('/workspace', 'employee')).user.phone, '+92 300 1234567');
  assert.equal(profile.location, 'Lahore');
  assert.equal((await call('/workspace', 'employee')).user.bio, 'Working on launch.');
  const listed = (await call('/workspace', 'first')).workspace.members.find(user => user.id === employee.id).user;
  assert.equal(listed.phone, undefined);
  assert.equal(listed.location, undefined);
  assert.equal(listed.bio, undefined);
  await call('/profile', 'employee', 'PATCH', { name: 'Updated Employee', bio: 'x'.repeat(501) }, 400);
  await call('/profile', 'employee', 'PATCH', { name: 'Updated Employee', phone: 'invalid' }, 400);
  await call('/profile', 'employee', 'PATCH', { name: 'Updated Employee', role: 'ADMIN' }, 400);
  assert.equal((await call('/profile', 'employee', 'PATCH', { name: 'Updated Employee', phone: '' })).phone, '');
  const projectPayload = { name: 'Launch', description: 'Project scope', status: 'ACTIVE', priority: 'HIGH', start_date: '', end_date: '', adminId: first.id };
  await call('/projects', 'employee', 'POST', projectPayload, 403);
  const project = await call('/projects', 'first', 'POST', { ...projectPayload, memberIds: [employee.id, stranger.id] }, 201);
  await call('/projects', 'first', 'POST', { ...projectPayload, name: 'Confidential' }, 201);
  const milestone = await call('/projects/' + project.id + '/milestones', 'second', 'POST',
    { title: 'Release', due_date: '2026-12-04', completed: false }, 201);
  await call('/milestones/' + milestone.id, 'employee', 'PATCH', { completed: true }, 403);
  const completed = await call('/milestones/' + milestone.id, 'first', 'PATCH', { completed: true });
  assert.equal(completed.completed, true);
  assert.equal(completed.title, milestone.title);
  await call('/milestones/' + milestone.id, 'first', 'PATCH', { completed: false });
  const reminderRoute = '/projects/' + project.id + '/reminders';
  const dueAt = new Date(Date.now() + 90_000);
  const reminderFields = { title: 'Check launch assets', dueAt: dueAt.toISOString() };
  await call(reminderRoute, 'employee', 'GET', undefined, 403);
  await call(reminderRoute, 'employee', 'POST', reminderFields, 403);
  await call(reminderRoute, 'first', 'POST', { ...reminderFields, dueAt: new Date(0).toISOString() }, 400);
  const reminder = await call(reminderRoute, 'first', 'POST', reminderFields, 201);
  const another = await call(reminderRoute, 'first', 'POST', { ...reminderFields, title: 'Remove this reminder' }, 201);
  await call(reminderRoute + '/' + another.id, 'first', 'DELETE');
  assert.equal((await call(reminderRoute, 'second')).scheduled.length, 0);
  await call(reminderRoute + '/' + reminder.id, 'second', 'PATCH', reminderFields, 404);
  await call(reminderRoute + '/' + reminder.id, 'second', 'DELETE', undefined, 404);
  await call(reminderRoute + '/' + reminder.id, 'first', 'PATCH', { ...reminderFields, title: 'Review launch assets' });
  await runCalendarReminders(new Date(+dueAt - 1));
  assert.equal((await call(reminderRoute, 'first')).sent.length, 0);
  await Promise.all([runCalendarReminders(dueAt), runCalendarReminders(dueAt)]);
  await runCalendarReminders(dueAt);
  assert.equal((await call(reminderRoute, 'first')).sent.length, 1);
  const calendarNotifications = (await call('/notifications?view=unread', 'first')).rows.filter(item => item.category === 'calendar');
  assert.equal(calendarNotifications.length, 1);
  assert.equal(calendarNotifications[0].title, 'Review launch assets');
  await call('/notifications/read', 'first', 'PATCH', { id: calendarNotifications[0].id });
  assert.equal((await call('/notifications?view=unread', 'first')).rows.some(item => item.category === 'calendar'), false);
  assert.equal((await call('/notifications', 'second')).rows.some(item => item.category === 'calendar'), false);
  const taskPayload = { title: 'Build', description: 'Task requirements', priority: 'HIGH', status: 'TODO', type: 'TASK',
    due_date: '2026-12-02', assigneeId: employee.id, milestoneId: milestone.id };
  const task = await call('/projects/' + project.id + '/tasks', 'first', 'POST', taskPayload, 201);
  await call('/tasks/' + task.id, 'stranger', 'GET', undefined, 404);
  await call('/tasks/' + task.id, 'employee', 'PATCH', taskPayload, 403);
  const workspace = await call('/workspace', 'employee');
  assert.equal(workspace.workspace.projects.length, 1);
  assert.deepEqual(workspace.workspace.members, []);
  assert.deepEqual(workspace.workspace.projects[0].members, []);
  assert.equal(workspace.workspace.projects[0].tasks.length, 1);

  const progressPath = '/tasks/' + task.id + '/progress';
  await call(progressPath, 'employee', 'PATCH', { status: 'IN_PROGRESS', progress: 101, blocker: '' }, 400);
  await call(progressPath, 'employee', 'PATCH', { status: 'IN_PROGRESS', progress: 55, blocker: 'Needs review' });
  assert.equal((await call('/tasks/' + task.id, 'second')).progress, 55);
  assert.equal((await call('/workspace', 'first')).workspace.projects.find(item => item.id === project.id).progress, 55);
  await runReminders(new Date('2026-12-03T12:00:00Z'));
  await runReminders(new Date('2026-12-03T12:15:00Z'));
  assert.equal(await db.notification.count({ where: { userId: employee.id, title: 'Overdue task: Build' } }), 1);
  await call('/notifications/read', 'employee', 'PATCH', {});
  assert.equal((await call('/notifications', 'employee')).unread, 0);

  const disguised = new FormData();
  disguised.append('files', new Blob([new Uint8Array([0, 255, 0, 100])], { type: 'text/plain' }), 'not-text.txt');
  await call('/tasks/' + task.id + '/submissions', 'employee', 'POST', disguised, 415);
  const form = new FormData();
  form.set('text', 'Progress report');
  form.set('links', 'https://example.test/report');
  form.append('files', new Blob(['test attachment'], { type: 'text/plain' }), 'report.txt');
  await call('/tasks/' + task.id + '/submissions', 'stranger', 'POST', form, 404);
  const submission = await call('/tasks/' + task.id + '/submissions', 'employee', 'POST', form, 201);
  assert.equal(submission.attachments.length, 1);
  assert.equal(await db.uploadBatch.count(), 0);
  assert.equal(submission.attachments[0].path, undefined);
  const file = '/files/' + submission.attachments[0].id;
  assert.equal(await call(file, 'employee'), 'test attachment');
  await call(file, 'stranger', 'GET', undefined, 404);
  await call('/submissions/' + submission.id + '/feedback', 'employee', 'POST', { text: 'Self approval', decision: 'APPROVED' }, 403);
  await call('/submissions/' + submission.id + '/feedback', 'second', 'POST', { text: 'Add a summary', decision: 'REVISION' }, 201);
  await call('/submissions/' + submission.id + '/feedback', 'employee', 'POST', { text: 'I will update it' }, 201);
  const history = await call('/submissions/' + submission.id, 'employee');
  assert.equal(history.status, 'REVISION');
  assert.equal(history.comments.length, 2);

  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFgAI/ScLbtAAAAABJRU5ErkJggg==', 'base64');
  function announcementForm(contents) {
    const form = new FormData();
    form.set('title', 'Team update');
    form.set('text', 'Deadline reminder');
    form.set('projectId', project.id);
    form.append('images', new Blob([contents], { type: 'image/png' }), 'launch.png');
    return form;
  }
  await call('/announcements', 'first', 'POST', announcementForm('not a PNG'), 415);
  await call('/announcements', 'employee', 'POST', announcementForm(png), 403);
  const announcement = await call('/announcements', 'first', 'POST', announcementForm(png), 201);
  assert.equal(announcement.images.length, 1);
  assert.equal(announcement.images[0].path, undefined);
  assert.equal(announcement.author.id, first.id);
  assert.equal(await db.uploadBatch.count(), 0);
  const imageUrl = '/announcements/' + announcement.id + '/images/' + announcement.images[0].id;
  const imageResponse = await fetch(base + '/api' + imageUrl, { headers: { Authorization: 'Bearer ' + sessionToken('employee') } });
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get('content-type'), 'image/png');
  assert.deepEqual(Buffer.from(await imageResponse.arrayBuffer()), png);
  await call(imageUrl, null, 'GET', undefined, 401);
  assert.equal((await call('/announcements/' + announcement.id, 'employee')).id, announcement.id);
  assert.equal((await call('/announcements', 'employee')).length, 1);
  await call('/projects/' + project.id + '/members/' + employee.id, 'first', 'PUT', { add: false });
  assert.equal((await call('/workspace', 'employee')).workspace.projects.length, 0);
  await call('/tasks/' + task.id, 'employee', 'GET', undefined, 404);
  assert.equal((await call('/announcements', 'employee')).length, 0);
  await call(imageUrl, 'employee', 'GET', undefined, 404);
  await call('/announcements/' + announcement.id, 'employee', 'GET', undefined, 404);
  const company = await call('/announcements', 'first', 'POST', { title: 'Company update', text: 'All hands', projectId: null }, 201);
  assert.deepEqual((await call('/announcements', 'employee')).map(item => item.id), [company.id]);
  assert.equal((await call('/submissions', 'employee')).rows.length, 1);
  assert.equal(await call(file, 'employee'), 'test attachment');

  await call('/trash', 'employee', 'GET', undefined, 403);
  const taskPath = '/tasks/' + task.id;
  const projectPath = '/projects/' + project.id;
  await call(taskPath, 'employee', 'DELETE', undefined, 403);
  await call('/trash' + taskPath, 'first', 'DELETE', { confirmation: task.title }, 404);
  assert.equal((await call(taskPath + '/delete-impact', 'first')).submissions, 1);
  await call(taskPath, 'first', 'DELETE');
  await call(taskPath, 'first', 'GET', undefined, 404);
  await call(file, 'employee', 'GET', undefined, 404);
  assert.equal((await call('/trash', 'first')).tasks[0].id, task.id);
  await call('/trash' + taskPath, 'first', 'DELETE', { confirmation: 'wrong' }, 400);
  await call(taskPath + '/restore', 'first', 'PATCH');
  assert.equal(await call(file, 'employee'), 'test attachment');

  await call('/milestones/' + milestone.id, 'employee', 'DELETE', undefined, 403);
  await call('/milestones/' + milestone.id, 'first', 'DELETE');
  assert.equal((await db.task.findUniqueOrThrow({ where: { id: task.id } })).milestoneId, null);
  const impact = await call(projectPath + '/delete-impact', 'first');
  assert.deepEqual(impact, { tasks: 1, milestones: 0, announcements: 1, submissions: 1 });
  await call(projectPath, 'first', 'DELETE');
  assert.equal((await call('/trash', 'first')).projects[0].id, project.id);
  await call(taskPath, 'first', 'GET', undefined, 404);
  await call(imageUrl, 'first', 'GET', undefined, 404);
  await call(projectPath + '/restore', 'first', 'PATCH');
  assert.equal((await call(taskPath, 'first')).id, task.id);
  await call('/announcements/' + company.id, 'employee', 'DELETE', undefined, 403);
  await call('/announcements/' + company.id, 'first', 'DELETE');
  await call('/announcements/' + company.id, 'employee', 'GET', undefined, 404);
  assert.equal((await call('/announcements/' + announcement.id, 'first')).id, announcement.id);

  await call('/submissions/' + submission.id + '/withdraw', 'employee', 'PATCH', {}, 409);
  const pending = await db.submission.create({ data: { taskId: task.id, userId: employee.id, links: [], text: 'Withdraw me' } });
  await call('/submissions/' + pending.id + '/withdraw', 'stranger', 'PATCH', {}, 404);
  await call('/submissions/' + pending.id + '/withdraw', 'first', 'PATCH', {}, 403);
  await call('/submissions/' + pending.id + '/withdraw', 'employee', 'PATCH', {});
  await call('/submissions/' + pending.id, 'first', 'GET', undefined, 404);
  assert.ok((await db.submission.findUniqueOrThrow({ where: { id: pending.id } })).withdrawnAt);

  const temporary = await call(projectPath + '/tasks', 'first', 'POST', { ...taskPayload, title: 'Temporary', milestoneId: '', assigneeId: '' }, 201);
  await call('/tasks/' + temporary.id, 'first', 'DELETE');
  await call('/trash/tasks/' + temporary.id, 'first', 'DELETE', { confirmation: temporary.title });
  assert.equal(await db.task.findUnique({ where: { id: temporary.id } }), null);

  await call('/people/' + employee.id, 'first', 'PATCH', { active: false, confirmed: true });
  await call('/attendance/me', 'employee', 'POST', { date: personal.today }, 403);
  const inactive = await call('/attendance/team', 'first');
  assert.equal(inactive.rows.find(row => row.id === employee.id).total, 1);
  await call(file, 'employee', 'GET', undefined, 403);
  await call(projectPath, 'first', 'DELETE');
  await call('/trash' + projectPath, 'first', 'DELETE', { confirmation: project.name });
  assert.equal(await db.project.findUnique({ where: { id: project.id } }), null);
  assert.equal(await db.submission.findUnique({ where: { id: submission.id } }), null);
  assert.equal(await db.announcement.findUnique({ where: { id: announcement.id } }), null);
  const cleanup = await db.uploadBatch.findMany();
  assert.equal(cleanup.flatMap(row => row.paths).length, 2);
  await removeAbandonedUploads(config);
  assert.equal(await db.uploadBatch.count(), 0);
  assert.equal(stored.size, 0);
  const cronSecret = 'fixture-private-cron-secret-minimum-32';
  const serverlessApp = createApp({ ...config, CRON_SECRET: cronSecret }, {
    jwtKey: publicKey.export({ type: 'spki', format: 'pem' }), serverless: true,
  });
  const functionServer = serverlessApp.listen(0, '127.0.0.1');
  await once(functionServer, 'listening');
  t.after(() => functionServer.close());
  const deployment = 'http://127.0.0.1:' + functionServer.address().port;
  async function functionCall(path, actor, { method = 'GET', body, status = 200 } = {}) {
    const headers = actor ? { Authorization: 'Bearer ' + sessionToken(actor) } : {};
    if (body) headers['Content-Type'] = 'application/json';
    const response = await fetch(deployment + '/api' + path, {
      method, body: body ? JSON.stringify(body) : undefined, headers, redirect: 'manual',
    });
    assert.equal(response.status, status, method + ' ' + path + ': ' + (response.ok ? '' : await response.clone().text()));
    return response;
  }

  assert.deepEqual(await (await functionCall('/healthz')).json(), { ok: true });
  await functionCall('/internal/cron/calendar', null, { status: 401 });
  assert.equal((await fetch(deployment + '/api/internal/cron/calendar', { headers: { Authorization: 'Bearer ' + cronSecret } })).status, 200);
  const cloudProject = await call('/projects', 'first', 'POST', { ...projectPayload, name: 'Cloud uploads', memberIds: [stranger.id] }, 201);
  const cloudTask = await call('/projects/' + cloudProject.id + '/tasks', 'first', 'POST', {
    ...taskPayload, title: 'Serverless work', assigneeId: stranger.id, milestoneId: '',
  }, 201);
  const submitPath = '/tasks/' + cloudTask.id + '/submissions';
  assert.equal((await (await functionCall('/upload-rules', 'stranger')).json()).direct, true);
  const large = Buffer.alloc(5 * 1024 * 1024, 'x');
  const reserve = await functionCall(submitPath + '/upload-draft', 'stranger', {
    method: 'POST', body: { files: [{ name: 'large.txt', mime: 'text/plain', size: large.length }] }, status: 201,
  });
  const draft = await reserve.json();
  assert.match(draft.urls[0], /object\/upload\/sign\//);
  const record = await db.uploadBatch.findUniqueOrThrow({ where: { id: draft.draftId } });
  await functionCall(submitPath, 'first', { method: 'POST', body: { draftId: draft.draftId }, status: 409 });
  stored.set(config.SUPABASE_BUCKET + '/' + record.paths[0], Buffer.concat([large, Buffer.from('x')]));
  await functionCall(submitPath, 'stranger', { method: 'POST', body: { draftId: draft.draftId }, status: 400 });
  stored.set(config.SUPABASE_BUCKET + '/' + record.paths[0], large);

  const direct = await functionCall(submitPath, 'stranger', { method: 'POST', body: { draftId: draft.draftId }, status: 201 });
  const cloudSubmission = await direct.json();
  assert.equal(cloudSubmission.attachments[0].size, large.length);
  await functionCall(submitPath, 'stranger', { method: 'POST', body: { draftId: draft.draftId }, status: 409 });
  const cloudDownload = '/files/' + cloudSubmission.attachments[0].id;
  const signedDownload = await (await functionCall(cloudDownload, 'stranger')).json();
  assert.match(signedDownload.downloadUrl, /token=test-download/);
  await functionCall(cloudDownload, 'employee', { status: 403 });

  const imageDraft = await (await functionCall('/announcements/upload-draft', 'first', {
    method: 'POST', body: { files: [{ name: 'preview.png', mime: 'image/png', size: png.length }] }, status: 201,
  })).json();
  const imageRecord = await db.uploadBatch.findUniqueOrThrow({ where: { id: imageDraft.draftId } });
  stored.set(config.SUPABASE_BUCKET + '/' + imageRecord.paths[0], png);
  const cloudPost = await (await functionCall('/announcements', 'first', { method: 'POST', status: 201,
    body: { draftId: imageDraft.draftId, title: 'Cloud announcement', text: 'Preview photo', projectId: cloudProject.id },
  })).json();
  const signedImage = await (await functionCall('/announcements/' + cloudPost.id + '/images/' + cloudPost.images[0].id, 'stranger')).json();
  assert.match(signedImage.downloadUrl, /token=test-download/);
  await db.uploadBatch.updateMany({ where: { ownerId: { not: null } }, data: { createdAt: new Date(Date.now() - 4 * 3_600_000) } });
  await removeAbandonedUploads(config);
  assert.equal(await db.uploadBatch.count(), 0);
  assert.equal(stored.size, 2);

  const [changeA, changeB] = await Promise.all([
    fetch(base + '/api/people/' + second.id, { method: 'PATCH', headers: { Authorization: 'Bearer ' + sessionToken('first'), 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'EMPLOYEE', confirmed: true }) }),
    fetch(base + '/api/people/' + first.id, { method: 'PATCH', headers: { Authorization: 'Bearer ' + sessionToken('second'), 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false, confirmed: true }) }),
  ]);
  assert.deepEqual([changeA.status, changeB.status].sort(), [200, 403]);
  assert.equal(await db.user.count({ where: { role: 'ADMIN', active: true } }), 1);
  assert.ok(await db.activity.count({ where: { action: 'Role changed' } }) >= 2);
});

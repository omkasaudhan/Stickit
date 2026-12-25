import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';

process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/stickit_features_test';
process.env.JWT_SECRET = 'stickit_features_test_secret_32chars';
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: app } = await import('../src/app.js');
const { connectDB, disconnectDB } = await import('../src/config/db.js');
const { initSocket } = await import('../src/sockets/index.js');

let httpServer;
let io;
let baseUrl;

async function apiRequest(path, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json();
  return { status: res.status, data };
}

before(async () => {
  await connectDB({ exitOnError: false });
  await mongoose.connection.dropDatabase();

  httpServer = http.createServer(app);
  io = initSocket(httpServer);
  app.set('io', io);

  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', resolve);
  });

  const address = httpServer.address();
  baseUrl = `http://127.0.0.1:${address.port}/api`;
});

after(async () => {
  io?.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await mongoose.connection.dropDatabase();
  await disconnectDB();
});

test('Extended Stickit features workflow', async () => {
  // 1. Register users
  const ownerRes = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name: 'Owner User', email: 'owner@stickit.test', password: 'password123' },
  });
  assert.equal(ownerRes.status, 201);
  const ownerToken = ownerRes.data.token;

  const memberRes = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name: 'Member User', email: 'member@stickit.test', password: 'password123' },
  });
  assert.equal(memberRes.status, 201);
  const memberToken = memberRes.data.token;
  const memberId = memberRes.data.user._id;

  // 2. Profile update, avatar upload, password change
  const profilePatch = await apiRequest('/auth/me', {
    method: 'PATCH',
    token: ownerToken,
    body: { name: 'Owner Updated', avatarColor: '#059669' },
  });
  assert.equal(profilePatch.status, 200);
  assert.equal(profilePatch.data.user.name, 'Owner Updated');
  assert.equal(profilePatch.data.user.avatarColor, '#059669');

  const pngBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex'
  );
  const avatarForm = new FormData();
  avatarForm.append('avatar', new Blob([pngBytes], { type: 'image/png' }), 'avatar.png');
  const avatarUpload = await fetch(`${baseUrl}/auth/me/avatar`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: avatarForm,
  });
  assert.equal(avatarUpload.status, 200);
  const avatarData = await avatarUpload.json();
  assert.ok(avatarData.user.avatarUrl.startsWith('/uploads/'));

  const clearAvatar = await apiRequest('/auth/me', {
    method: 'PATCH',
    token: ownerToken,
    body: { avatarUrl: '' },
  });
  assert.equal(clearAvatar.status, 200);

  const pwRes = await apiRequest('/auth/password', {
    method: 'PATCH',
    token: ownerToken,
    body: { currentPassword: 'password123', newPassword: 'newpassword123' },
  });
  assert.equal(pwRes.status, 200);

  const reloginRes = await apiRequest('/auth/login', {
    method: 'POST',
    body: { email: 'owner@stickit.test', password: 'newpassword123' },
  });
  assert.equal(reloginRes.status, 200);

  // 3. Project templates + creation + settings + column reorder + label palette
  const tplRes = await apiRequest('/projects/templates', { token: ownerToken });
  assert.equal(tplRes.status, 200);
  assert.ok(tplRes.data.templates.some((t) => t.key === 'sprint'));

  const createProj = await apiRequest('/projects', {
    method: 'POST',
    token: ownerToken,
    body: {
      title: 'Sprint Workspace',
      templateKey: 'sprint',
      includeSampleTasks: true,
    },
  });
  assert.equal(createProj.status, 201);
  const project = createProj.data.project;
  assert.equal(project.columns.length, 6);
  assert.equal(project.taskCount, 3);

  const reversedIds = [...project.columns].reverse().map((c) => c._id);
  const updateProj = await apiRequest(`/projects/${project._id}`, {
    method: 'PATCH',
    token: ownerToken,
    body: {
      title: 'Sprint Workspace v2',
      columnOrder: reversedIds,
      labelPalette: [{ name: 'urgent-fix', color: '#dc2626' }],
    },
  });
  assert.equal(updateProj.status, 200);
  assert.equal(updateProj.data.project.title, 'Sprint Workspace v2');
  assert.equal(updateProj.data.project.columns[0]._id, reversedIds[0]);

  // 4. Shareable invite link & email invite
  const shareInvite = await apiRequest(`/projects/${project._id}/invites`, {
    method: 'POST',
    token: ownerToken,
    body: { role: 'member' },
  });
  assert.equal(shareInvite.status, 201);

  const emailInvite = await apiRequest(`/projects/${project._id}/invites`, {
    method: 'POST',
    token: ownerToken,
    body: { email: 'someone-else@stickit.test', role: 'admin' },
  });
  assert.equal(emailInvite.status, 201);

  const wrongEmailAccept = await apiRequest(
    `/invites/${emailInvite.data.invite.token}/accept`,
    { method: 'POST', token: memberToken }
  );
  assert.equal(wrongEmailAccept.status, 403);

  const inspectShare = await apiRequest(`/invites/${shareInvite.data.invite.token}`);
  assert.equal(inspectShare.status, 200);
  assert.equal(inspectShare.data.invite.project._id, project._id);

  const acceptShare = await apiRequest(
    `/invites/${shareInvite.data.invite.token}/accept`,
    { method: 'POST', token: memberToken }
  );
  assert.equal(acceptShare.status, 200);
  assert.equal(acceptShare.data.project.members.length, 2);

  const revokeRes = await apiRequest(
    `/projects/${project._id}/invites/${emailInvite.data.invite._id}`,
    { method: 'DELETE', token: ownerToken }
  );
  assert.equal(revokeRes.status, 200);

  // 5. Tasks: create, dependencies + cycle rejection, subtasks, attachment + cover, duplicate, move notification, archive/restore
  const boardRes = await apiRequest(`/projects/${project._id}`, { token: ownerToken });
  const existingTasks = boardRes.data.tasks;
  const colA = project.columns[0]._id;
  const colB = project.columns[1]._id;

  const taskARes = await apiRequest(`/projects/${project._id}/tasks`, {
    method: 'POST',
    token: ownerToken,
    body: {
      title: 'Prereq Milestone',
      columnId: colA,
      isMilestone: true,
      assignees: [memberId],
      dueDate: new Date(Date.now() - 86400000).toISOString(),
    },
  });
  assert.equal(taskARes.status, 201);
  const taskA = taskARes.data.task;

  const taskBRes = await apiRequest(`/projects/${project._id}/tasks`, {
    method: 'POST',
    token: ownerToken,
    body: {
      title: 'Dependent Task',
      columnId: colA,
      blockedBy: [taskA._id],
      assignees: [memberId],
    },
  });
  assert.equal(taskBRes.status, 201);
  const taskB = taskBRes.data.task;
  assert.equal(taskB.blockedBy.length, 1);

  // Circular dependency A -> B -> A must fail with 400
  const cycleRes = await apiRequest(`/tasks/${taskA._id}`, {
    method: 'PATCH',
    token: ownerToken,
    body: { blockedBy: [taskB._id] },
  });
  assert.equal(cycleRes.status, 400);

  // Subtasks CRUD
  const addSub = await apiRequest(`/tasks/${taskB._id}/subtasks`, {
    method: 'POST',
    token: ownerToken,
    body: { title: 'Step 1', assignee: memberId },
  });
  assert.equal(addSub.status, 201);
  const subId = addSub.data.task.subtasks[0]._id;

  const toggleSub = await apiRequest(`/tasks/${taskB._id}/subtasks/${subId}`, {
    method: 'PATCH',
    token: ownerToken,
    body: { completed: true },
  });
  assert.equal(toggleSub.status, 200);
  assert.equal(toggleSub.data.task.subtasks[0].completed, true);

  // Attachment upload + cover + delete
  const attForm = new FormData();
  attForm.append('file', new Blob([pngBytes], { type: 'image/png' }), 'cover.png');
  attForm.append('setAsCover', 'true');
  const attUpload = await fetch(`${baseUrl}/tasks/${taskB._id}/attachments`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${ownerToken}` },
    body: attForm,
  });
  assert.equal(attUpload.status, 201);
  const attData = await attUpload.json();
  assert.equal(attData.task.attachments.length, 1);
  assert.ok(attData.task.coverImage.startsWith('/uploads/'));

  const delAtt = await apiRequest(
    `/tasks/${taskB._id}/attachments/${attData.task.attachments[0]._id}`,
    { method: 'DELETE', token: ownerToken }
  );
  assert.equal(delAtt.status, 200);
  assert.equal(delAtt.data.task.coverImage, '');

  // Duplicate task
  const dupRes = await apiRequest(`/tasks/${taskB._id}/duplicate`, {
    method: 'POST',
    token: ownerToken,
    body: {},
  });
  assert.equal(dupRes.status, 201);
  assert.ok(dupRes.data.task.title.includes('(Copy)'));
  assert.equal(dupRes.data.task.subtasks[0].completed, false);

  // Move task across columns -> triggers task_moved notification for member
  const moveRes = await apiRequest(`/tasks/${taskB._id}/move`, {
    method: 'PATCH',
    token: ownerToken,
    body: { targetColumnId: colB, targetPosition: 0 },
  });
  assert.equal(moveRes.status, 200);

  const memberNotifs = await apiRequest('/notifications', { token: memberToken });
  assert.ok(
    memberNotifs.data.notifications.some((n) => n.type === 'task_moved'),
    'Expected task_moved notification for assignee'
  );

  // Complete taskA, archive & restore duplicate
  const completeA = await apiRequest(`/tasks/${taskA._id}`, {
    method: 'PATCH',
    token: ownerToken,
    body: { completed: true },
  });
  assert.equal(completeA.status, 200);
  assert.equal(completeA.data.task.completed, true);
  assert.ok(completeA.data.task.completedAt);

  const archiveDup = await apiRequest(`/tasks/${dupRes.data.task._id}`, {
    method: 'PATCH',
    token: ownerToken,
    body: { archived: true },
  });
  assert.equal(archiveDup.status, 200);
  assert.equal(archiveDup.data.task.archived, true);

  const archivedList = await apiRequest(`/projects/${project._id}/tasks/archived`, {
    token: ownerToken,
  });
  assert.equal(archivedList.status, 200);
  assert.equal(archivedList.data.tasks.length, 1);

  const restoreDup = await apiRequest(`/tasks/${dupRes.data.task._id}`, {
    method: 'PATCH',
    token: ownerToken,
    body: { archived: false },
  });
  assert.equal(restoreDup.status, 200);
  assert.equal(restoreDup.data.task.archived, false);

  // 6. My Tasks, Activity Logs, Analytics
  const myTasksRes = await apiRequest('/tasks/my', { token: memberToken });
  assert.equal(myTasksRes.status, 200);
  assert.ok(myTasksRes.data.tasks.length >= 3);

  const projActs = await apiRequest(`/projects/${project._id}/activities`, {
    token: ownerToken,
  });
  assert.equal(projActs.status, 200);
  assert.ok(projActs.data.activities.length >= 5);

  const taskActs = await apiRequest(`/tasks/${taskB._id}/activities`, {
    token: ownerToken,
  });
  assert.equal(taskActs.status, 200);
  assert.ok(taskActs.data.activities.length >= 3);

  const analyticsRes = await apiRequest(`/projects/${project._id}/analytics`, {
    token: ownerToken,
  });
  assert.equal(analyticsRes.status, 200);
  assert.equal(
    analyticsRes.data.analytics.totalTasks,
    existingTasks.length + 3
  );
  assert.ok(analyticsRes.data.analytics.completedTasks >= 1);
  assert.ok(analyticsRes.data.analytics.milestoneTasks >= 1);

  // Delete project cleans up everything
  const delProj = await apiRequest(`/projects/${project._id}`, {
    method: 'DELETE',
    token: ownerToken,
  });
  assert.equal(delProj.status, 200);
});

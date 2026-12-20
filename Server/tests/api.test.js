import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';
import mongoose from 'mongoose';
import { io as ioClient } from 'socket.io-client';

process.env.MONGO_URI = 'mongodb://127.0.0.1:27017/stickit_test';
process.env.JWT_SECRET = 'stickit_integration_test_secret_key_32chars';
process.env.NODE_ENV = 'test';
process.env.CLIENT_URL = 'http://localhost:5173';

const { default: app } = await import('../src/app.js');
const { connectDB } = await import('../src/config/db.js');
const { initSocket } = await import('../src/sockets/index.js');

let httpServer;
let io;
let baseUrl;
let socketOrigin;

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

function waitForEvent(socket, eventName, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Timed out waiting for socket event: ${eventName}`));
    }, timeoutMs);

    socket.once(eventName, (payload) => {
      clearTimeout(timer);
      resolve(payload);
    });
  });
}

before(async () => {
  await connectDB();
  await mongoose.connection.dropDatabase();

  httpServer = http.createServer(app);
  io = initSocket(httpServer);
  app.set('io', io);

  await new Promise((resolve) => {
    httpServer.listen(0, '127.0.0.1', resolve);
  });

  const address = httpServer.address();
  socketOrigin = `http://127.0.0.1:${address.port}`;
  baseUrl = `${socketOrigin}/api`;
});

after(async () => {
  io?.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await mongoose.connection.dropDatabase();
  await mongoose.connection.close();
});

test('Full Stickit API & WebSocket workflow', async () => {
  // 1. Health check
  const health = await apiRequest('/health');
  assert.equal(health.status, 200);
  assert.equal(health.data.status, 'ok');
  assert.equal(health.data.database, 'connected');

  // 2. Register Alice, Bob, and Charlie
  const aliceReg = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name: 'Alice Chen', email: 'alice@stickit.test', password: 'password123' },
  });
  assert.equal(aliceReg.status, 201);
  assert.ok(aliceReg.data.token);

  const dupReg = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name: 'Alice Dup', email: 'alice@stickit.test', password: 'password123' },
  });
  assert.equal(dupReg.status, 409);

  const bobReg = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name: 'Bob Builder', email: 'bob@stickit.test', password: 'password123' },
  });
  assert.equal(bobReg.status, 201);

  const charlieReg = await apiRequest('/auth/register', {
    method: 'POST',
    body: { name: 'Charlie Outsider', email: 'charlie@stickit.test', password: 'password123' },
  });
  assert.equal(charlieReg.status, 201);

  const aliceToken = aliceReg.data.token;
  const bobToken = bobReg.data.token;
  const charlieToken = charlieReg.data.token;

  // Login + /me + unauthorized check
  const unauthMe = await apiRequest('/auth/me');
  assert.equal(unauthMe.status, 401);

  const aliceLogin = await apiRequest('/auth/login', {
    method: 'POST',
    body: { email: 'alice@stickit.test', password: 'password123' },
  });
  assert.equal(aliceLogin.status, 200);

  const userSearch = await apiRequest('/auth/users/search?q=Bob', {
    token: aliceToken,
  });
  assert.equal(userSearch.status, 200);
  assert.equal(userSearch.data.users.length, 1);
  assert.equal(userSearch.data.users[0]._id, bobReg.data.user._id);

  // 3. Create group project with Bob as member
  const projectRes = await apiRequest('/projects', {
    method: 'POST',
    token: aliceToken,
    body: {
      title: 'Stickit Launch Board',
      description: 'Core collaborative MVP',
      memberIds: [bobReg.data.user._id],
    },
  });
  assert.equal(projectRes.status, 201);
  const project = projectRes.data.project;
  assert.equal(project.members.length, 2);
  assert.equal(project.columns.length, 4);

  // Charlie cannot view project
  const forbiddenBoard = await apiRequest(`/projects/${project._id}`, {
    token: charlieToken,
  });
  assert.equal(forbiddenBoard.status, 403);

  // 4. Connect Bob & Charlie & Alice sockets
  const bobSocket = ioClient(socketOrigin, {
    auth: { token: bobToken },
    transports: ['websocket'],
  });
  const aliceSocket = ioClient(socketOrigin, {
    auth: { token: aliceToken },
    transports: ['websocket'],
  });
  const charlieSocket = ioClient(socketOrigin, {
    auth: { token: charlieToken },
    transports: ['websocket'],
  });

  await Promise.all([
    waitForEvent(bobSocket, 'connect'),
    waitForEvent(aliceSocket, 'connect'),
    waitForEvent(charlieSocket, 'connect'),
  ]);

  try {
    // Charlie rejected from joining Alice/Bob's project room
    const charlieJoin = await new Promise((resolve) => {
      charlieSocket.emit('project:join', project._id, resolve);
    });
    assert.equal(charlieJoin.ok, false);

    // Bob & Alice join project room
    const bobJoin = await new Promise((resolve) => {
      bobSocket.emit('project:join', project._id, resolve);
    });
    assert.equal(bobJoin.ok, true);

    const aliceJoin = await new Promise((resolve) => {
      aliceSocket.emit('project:join', project._id, resolve);
    });
    assert.equal(aliceJoin.ok, true);

    // 5. Alice creates a task assigned to Bob -> Bob receives real-time task + notification
    const todoCol = project.columns[0];
    const inProgressCol = project.columns[1];

    const taskCreatedPromise = waitForEvent(bobSocket, 'task:created');
    const bobNotifPromise = waitForEvent(bobSocket, 'notification:new');

    const createTaskRes = await apiRequest(`/projects/${project._id}/tasks`, {
      method: 'POST',
      token: aliceToken,
      body: {
        title: 'Build WebSocket Sync',
        description: 'Emit board events in real time',
        columnId: todoCol._id,
        priority: 'high',
        labels: ['realtime'],
        assignees: [bobReg.data.user._id],
      },
    });
    assert.equal(createTaskRes.status, 201);
    const task = createTaskRes.data.task;

    const [taskCreatedEvt, bobNotifEvt] = await Promise.all([
      taskCreatedPromise,
      bobNotifPromise,
    ]);
    assert.equal(taskCreatedEvt.task._id, task._id);
    assert.equal(bobNotifEvt.type, 'task_assigned');

    // 6. Alice moves task to In Progress -> Bob receives task:moved
    const taskMovedPromise = waitForEvent(bobSocket, 'task:moved');
    const moveRes = await apiRequest(`/tasks/${task._id}/move`, {
      method: 'PATCH',
      token: aliceToken,
      body: { targetColumnId: inProgressCol._id, targetPosition: 0 },
    });
    assert.equal(moveRes.status, 200);
    assert.equal(moveRes.data.task.columnId, inProgressCol._id);

    const movedEvt = await taskMovedPromise;
    assert.equal(movedEvt.task.columnId, inProgressCol._id);

    // 7. Bob comments mentioning @Alice Chen -> Alice receives comment:created & mention notification
    const commentEvtPromise = waitForEvent(aliceSocket, 'comment:created');
    const aliceNotifPromise = waitForEvent(aliceSocket, 'notification:new');

    const commentRes = await apiRequest(`/tasks/${task._id}/comments`, {
      method: 'POST',
      token: bobToken,
      body: {
        content: 'Hey @Alice Chen this column move worked cleanly!',
      },
    });
    assert.equal(commentRes.status, 201);
    assert.equal(commentRes.data.commentCount, 1);

    const [commentEvt, aliceNotifEvt] = await Promise.all([
      commentEvtPromise,
      aliceNotifPromise,
    ]);
    assert.equal(commentEvt.comment._id, commentRes.data.comment._id);
    assert.equal(aliceNotifEvt.type, 'mention');

    // 8. Notifications API & mark all read
    const bobNotifs = await apiRequest('/notifications', { token: bobToken });
    assert.equal(bobNotifs.status, 200);
    assert.ok(bobNotifs.data.unreadCount >= 2); // project_invite + task_assigned

    const readAll = await apiRequest('/notifications/read-all', {
      method: 'PATCH',
      token: bobToken,
    });
    assert.equal(readAll.status, 200);
    assert.equal(readAll.data.unreadCount, 0);

    // 9. Cleanup: delete comment, task, and project
    const delComment = await apiRequest(
      `/comments/${commentRes.data.comment._id}`,
      { method: 'DELETE', token: bobToken }
    );
    assert.equal(delComment.status, 200);
    assert.equal(delComment.data.commentCount, 0);

    const delTask = await apiRequest(`/tasks/${task._id}`, {
      method: 'DELETE',
      token: aliceToken,
    });
    assert.equal(delTask.status, 200);

    const delProject = await apiRequest(`/projects/${project._id}`, {
      method: 'DELETE',
      token: aliceToken,
    });
    assert.equal(delProject.status, 200);
  } finally {
    bobSocket.disconnect();
    aliceSocket.disconnect();
    charlieSocket.disconnect();
  }
});

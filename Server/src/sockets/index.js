import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { Project } from '../models/Projects.js';
import { User } from '../models/User.js';

function parseCookies(cookieHeader = '') {
  return cookieHeader.split(';').reduce((acc, part) => {
    const [rawKey, ...rest] = part.trim().split('=');
    if (rawKey) {
      acc[rawKey] = decodeURIComponent(rest.join('='));
    }
    return acc;
  }, {});
}

export function initSocket(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.clientUrl,
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const authHeader = socket.handshake.headers?.authorization;
      const bearerToken =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : null;
      const cookieToken = parseCookies(
        socket.handshake.headers?.cookie
      ).stickit_token;
      const token =
        socket.handshake.auth?.token || bearerToken || cookieToken;

      if (!token) {
        return next(new Error('Authentication token missing'));
      }

      const decoded = jwt.verify(token, env.jwtSecret);
      const user = await User.findById(decoded.sub).select(
        'name email avatarColor avatarUrl'
      );

      if (!user) {
        return next(new Error('User not found'));
      }

      socket.user = user;
      return next();
    } catch {
      return next(new Error('Invalid or expired socket token'));
    }
  });

  io.on('connection', (socket) => {
    const userRoom = `user:${socket.user._id.toString()}`;
    socket.join(userRoom);

    socket.on('project:join', async (projectId, callback) => {
      try {
        if (!mongoose.isValidObjectId(projectId)) {
          callback?.({ ok: false, error: 'Invalid project ID' });
          return;
        }

        const isMember = await Project.exists({
          _id: projectId,
          'members.user': socket.user._id,
        });

        if (!isMember) {
          callback?.({ ok: false, error: 'Access denied' });
          return;
        }

        socket.join(`project:${projectId}`);
        callback?.({ ok: true });
      } catch {
        callback?.({ ok: false, error: 'Failed to join project room' });
      }
    });

    socket.on('project:leave', (projectId) => {
      if (projectId) {
        socket.leave(`project:${projectId}`);
      }
    });

    socket.on('task:typing', ({ projectId, taskId, isTyping }) => {
      if (!projectId || !taskId) return;
      const room = `project:${projectId}`;
      if (!socket.rooms.has(room)) return;

      socket.to(room).emit('task:typing', {
        taskId,
        isTyping: Boolean(isTyping),
        user: {
          _id: socket.user._id.toString(),
          name: socket.user.name,
        },
      });
    });
  });

  return io;
}

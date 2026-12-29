const { Server } = require('socket.io');
const jwt = require('jsonwebtoken');
const Notification = require('../models/Notification');
const { getJwtSecret } = require('../middleware/auth');

let ioInstance = null;

function initSocket(httpServer, corsOrigin) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ['GET', 'POST', 'PUT', 'DELETE'],
      credentials: true,
    },
  });

  ioInstance.use((socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) {
        return next(new Error('Authentication required'));
      }
      const decoded = jwt.verify(token, getJwtSecret());
      socket.userId = decoded.id;
      next();
    } catch (err) {
      next(new Error('Invalid socket token'));
    }
  });

  ioInstance.on('connection', (socket) => {
    if (socket.userId) {
      socket.join(`user:${socket.userId}`);
    }

    socket.on('join:project', (projectId) => {
      if (projectId) socket.join(`project:${projectId}`);
    });

    socket.on('leave:project', (projectId) => {
      if (projectId) socket.leave(`project:${projectId}`);
    });
  });

  return ioInstance;
}

/**
 * Persist a notification in MongoDB and push via Socket.IO in real time.
 */
async function createAndEmitNotification({
  userIds = [],
  title,
  message,
  type = 'system',
  relatedProject = null,
  relatedTask = null,
}) {
  const uniqueIds = [...new Set(userIds.filter(Boolean).map((id) => id.toString()))];
  if (uniqueIds.length === 0) return [];

  const created = await Notification.insertMany(
    uniqueIds.map((uid) => ({
      userId: uid,
      title,
      message,
      type,
      relatedProject,
      relatedTask,
    }))
  );

  if (ioInstance) {
    created.forEach((notif) => {
      ioInstance.to(`user:${notif.userId.toString()}`).emit('notification:new', notif);
    });
  }

  return created;
}

function emitProjectUpdate(projectId, eventName, payload) {
  if (ioInstance && projectId) {
    ioInstance.to(`project:${projectId.toString()}`).emit(eventName, payload);
  }
}

module.exports = {
  initSocket,
  createAndEmitNotification,
  emitProjectUpdate,
};

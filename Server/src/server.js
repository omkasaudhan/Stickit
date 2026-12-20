import http from 'node:http';
import mongoose from 'mongoose';
import app from './app.js';
import { env } from './config/env.js';
import { connectDB } from './config/db.js';
import { initSocket } from './sockets/index.js';

async function startServer() {
  await connectDB();

  const httpServer = http.createServer(app);
  const io = initSocket(httpServer);

  // Makes Socket.io accessible inside Express route controllers
  app.set('io', io);

  httpServer.listen(env.port, () => {
    console.log(`Stickit server running in ${env.nodeEnv} mode on port ${env.port}`);
  });

  const shutdown = async (signal) => {
    console.log(`\n${signal} received. Closing server...`);
    httpServer.close(async () => {
      await mongoose.connection.close();
      console.log('HTTP server and MongoDB connection closed.');
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

startServer();
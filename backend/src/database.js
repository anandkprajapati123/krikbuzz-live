import mongoose from 'mongoose';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {Ball, User, Prediction, Chat, InningsReview} from './models/index.js';

export async function connectDatabase({uri, temporary = false} = {}) {
  let local;
  async function close() {
    await mongoose.disconnect();
    if (local) await local.stop({doCleanup: temporary, force: false});
  }
  try {
    if (!uri) {
      if (!temporary && process.env.NODE_ENV === 'production') {
        throw new Error('Set MONGODB_URI in production.');
      }
      const {MongoMemoryServer} = await import('mongodb-memory-server-core');
      const instance = {dbName: 'krikbuzz', storageEngine: 'wiredTiger',
        args: process.platform === 'win32' ? [] : ['--nounixsocket']};
      if (!temporary) {
        instance.dbPath = resolve('.data/mongo');
        await mkdir(instance.dbPath, {recursive: true});
        console.log('Starting local MongoDB. The first run may download a MongoDB binary.');
      }
      local = await MongoMemoryServer.create({instance, binary: {version: '7.0.24'}});
      uri = local.getUri('krikbuzz');
    }
    await mongoose.connect(uri, {serverSelectionTimeoutMS: 10000});
    await Promise.all([User.init(), Ball.init(), Prediction.init(), Chat.init(), InningsReview.init()]);
    return close;
  } catch (error) {
    await close();
    throw error;
  }
}

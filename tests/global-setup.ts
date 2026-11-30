import { MongoMemoryReplSet } from 'mongodb-memory-server';
import path from 'node:path';

let rs: MongoMemoryReplSet;
export default async function setup() {
  // A throwaway replica set per run. Tests never read MONGODB_URI from .env, so they cannot reach a real database.
  rs = await MongoMemoryReplSet.create({ binary: { version: '8.0.4', downloadDir: path.resolve('.data/mongo-bin') }, replSet: { count: 1, storageEngine: 'wiredTiger' } });
  process.env.TEST_MONGODB_URI = rs.getUri();
  return async () => { await rs.stop({ doCleanup: true }); };
}

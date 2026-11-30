// MongoDB that runs locally without Docker: a real mongod (single-node replica set, so transactions work).
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
const dbPath = path.resolve('.data/mongo');
mkdirSync(dbPath, { recursive: true });
const port = Number(process.env.LOCAL_MONGO_PORT ?? 27027);
const rs = await MongoMemoryReplSet.create({
  binary: { version: '8.0.4', downloadDir: path.resolve('.data/mongo-bin') },
  replSet: { name: 'rs0', count: 1, storageEngine: 'wiredTiger' },
  instanceOpts: [{ port, dbPath, storageEngine: 'wiredTiger' }],
});
console.log('MongoDB local ready: mongodb://127.0.0.1:' + port + '/?replicaSet=rs0');
const stop = async () => { await rs.stop({ doCleanup: false }); process.exit(0); };
process.on('SIGINT', stop); process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);

// Run as a separate OS process by coordination.db.test.ts: takes a lock, says
// so, and then waits to be killed. Not a test itself.
import { ReceiptLocks, type LockName } from "./coordination.js";

const [url, name] = process.argv.slice(2) as [string, LockName];
const locks = ReceiptLocks.fromUrl(url, { heartbeatMs: 200 });
const lease = await locks.tryAcquire(name);
console.log(lease ? "LOCKED" : "BUSY");
if (lease) setInterval(() => undefined, 1000);
else process.exit(0);

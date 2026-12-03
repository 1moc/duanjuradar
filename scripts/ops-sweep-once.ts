// One-shot content.sweep: enqueue due articles, then exit. Does not start a second worker.
import { sweepUnprocessed } from "@aihot/backend/jobs/content";
import { closeDb } from "@aihot/backend/db";
const result = await sweepUnprocessed();
console.log(JSON.stringify({ enqueued: result.enqueued }));
await closeDb();

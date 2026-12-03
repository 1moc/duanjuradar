import { runClueDiscoveryJob } from "@aihot/backend/sources/clue-job";
import { closeDb } from "@aihot/backend/db";

const result = await runClueDiscoveryJob();
console.log(JSON.stringify(result, null, 2));
await closeDb();

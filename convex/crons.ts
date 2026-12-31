import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();
/** Companies rewrite these pages quietly. Read ours again every day and keep what changed. */
crons.daily("read the real pages again", { hourUTC: 9, minuteUTC: 17 }, internal.levels.readAll);
export default crons;

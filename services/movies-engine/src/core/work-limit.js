// Bound expensive source searches across all titles in this process.
export function createWorkLimit(concurrency, maxQueued) {
  if (!Number.isInteger(concurrency) || concurrency < 1 || !Number.isInteger(maxQueued) || maxQueued < 0) throw new Error("Invalid work limit");
  let active = 0;
  const queue = [];
  return async function run(work) {
    if (active >= concurrency) {
      if (queue.length >= maxQueued) {
        const error = new Error("Source search is busy. Please retry shortly.");
        error.code = "WORK_BUSY";
        throw error;
      }
      await new Promise(resolve => queue.push(resolve));
    } else {
      active++;
    }
    try { return await work(); }
    finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}

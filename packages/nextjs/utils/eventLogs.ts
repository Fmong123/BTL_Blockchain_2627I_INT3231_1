// RPC providers commonly limit eth_getLogs ranges. Preserve order and propagate
// errors instead of returning a partial event history as if it were complete.
export async function readEventLogs<T>(
  fromBlock: bigint,
  toBlock: bigint,
  read: (from: bigint, to: bigint) => Promise<readonly T[]>,
): Promise<T[]> {
  if (fromBlock < 0n || toBlock < 0n) throw new Error("Invalid block range.");
  const events: T[] = [];
  for (let from = fromBlock; from <= toBlock; from += blockWindow) {
    const to = from + blockWindow - 1n < toBlock ? from + blockWindow - 1n : toBlock;
    events.push(...(await read(from, to)));
  }
  return events;
}

const blockWindow = 500n;

export async function findRecentEvent<T>(
  fromBlock: bigint,
  toBlock: bigint,
  read: (from: bigint, to: bigint) => Promise<readonly T[]>,
): Promise<T | undefined> {
  for (let to = toBlock; to >= fromBlock; ) {
    const from = to - blockWindow + 1n > fromBlock ? to - blockWindow + 1n : fromBlock;
    const event = (await read(from, to)).at(-1);
    if (event) return event;
    to = from - 1n;
  }
}

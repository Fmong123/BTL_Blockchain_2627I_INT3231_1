import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex } from "@noble/hashes/utils";

const CHUNK_BYTES = 4 * 1024 * 1024;

export async function hashFile(
  file: File,
  { signal, onProgress }: { signal?: AbortSignal; onProgress?: (percent: number) => void } = {},
): Promise<`0x${string}`> {
  const hash = sha256.create();
  try {
    signal?.throwIfAborted();
    for (let offset = 0; offset < file.size; offset += CHUNK_BYTES) {
      const end = Math.min(offset + CHUNK_BYTES, file.size);
      const chunk = await file.slice(offset, end).arrayBuffer();
      signal?.throwIfAborted();
      hash.update(new Uint8Array(chunk));
      onProgress?.(Math.floor((end / file.size) * 100));
    }
    signal?.throwIfAborted();
    return `0x${bytesToHex(hash.digest())}`;
  } finally {
    hash.destroy();
  }
}

import type { Socket } from 'socket.io-client';

/** Difference between the server clock and ours, in ms. */
let offset = 0;

export const serverNow = () => Date.now() + offset;

/**
 * NTP-style clock sync: ping a few times and keep the sample with the lowest round trip,
 * since that one has the least network noise.
 */
export async function syncClock(socket: Socket, samples = 5): Promise<void> {
  let best: { rtt: number; offset: number } | null = null;
  for (let i = 0; i < samples; i++) {
    const t0 = Date.now();
    try {
      const serverTime: number = await socket.timeout(3000).emitWithAck('time:ping');
      const t1 = Date.now();
      const rtt = t1 - t0;
      const sampleOffset = serverTime - (t0 + t1) / 2;
      if (!best || rtt < best.rtt) best = { rtt, offset: sampleOffset };
    } catch {
      /* timed out — skip this sample */
    }
  }
  if (best) offset = best.offset;
}

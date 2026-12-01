/** Suppress repeated view-driven requests for the same observed room state.
 * Only the server decides whether an ARO flag actually needs changing.
 * Failed requests remain retryable; real clinical changes are never debounced.
 */
export function createAroReconciler(
  send: (roomId: string) => Promise<void>,
  now: () => number = Date.now,
) {
  const entries = new Map<string, { signature: string; pending: boolean; retryAt: number }>();
  return async (roomId: string, signature: string): Promise<void> => {
    const existing = entries.get(roomId);
    if (existing?.pending || (existing?.signature === signature && now() < existing.retryAt)) return;
    const entry = { signature, pending: true, retryAt: Number.POSITIVE_INFINITY };
    entries.set(roomId, entry);
    try {
      await send(roomId);
    } catch {
      entry.retryAt = now() + 60_000;
    } finally {
      entry.pending = false;
    }
  };
}

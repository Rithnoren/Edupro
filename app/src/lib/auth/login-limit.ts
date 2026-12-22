const WINDOW_MS = 15 * 60 * 1000;
// One client gets fewer tries than the account as a whole, so a single person cannot lock themselves out from elsewhere.
const PER_ADDRESS = 5;
// The address comes from a header the client can change, so the account limit is the one that holds.
const PER_ACCOUNT = 10;

/** Counts live in this server process and are lost on restart. */
export function createLoginLimiter(clock: () => number = Date.now) {
  const attempts = new Map<string, { count: number; reset: number }>();
  const keys = (address: string, email: string) =>
    [
      [`address:${address}|${email}`, PER_ADDRESS],
      [`account:${email}`, PER_ACCOUNT],
    ] as const;

  return {
    /** Records an attempt before the password is checked, so parallel guesses are counted too. */
    allow(address: string, email: string) {
      const now = clock();
      if (attempts.size > 10_000) for (const [key, entry] of attempts) if (entry.reset <= now) attempts.delete(key);
      const entries = keys(address, email).map(([key, max]) => {
        const found = attempts.get(key);
        return { key, max, entry: found && found.reset > now ? found : { count: 0, reset: now + WINDOW_MS } };
      });
      if (entries.some(({ entry, max }) => entry.count >= max)) return false;
      for (const { key, entry } of entries) attempts.set(key, { ...entry, count: entry.count + 1 });
      return true;
    },
    /** Call after a successful sign-in. */
    clear(address: string, email: string) {
      for (const [key] of keys(address, email)) attempts.delete(key);
    },
  };
}

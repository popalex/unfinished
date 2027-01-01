export function createProbe(
  name: "database" | "media",
  run: () => Promise<unknown>,
) {
  let cached: Promise<boolean> | undefined;
  let expires = 0;

  return function check() {
    if (cached && performance.now() < expires) return cached;

    // Share a timeout until the underlying operation settles. A stalled disk
    // must not accumulate more writes on each request.
    expires = Infinity;
    const { promise, resolve } = Promise.withResolvers<boolean>();
    const timer = setTimeout(() => resolve(false), 2000);
    function finish(ok: boolean) {
      clearTimeout(timer);
      expires = performance.now() + 3000;
      resolve(ok);
    }
    void Promise.resolve()
      .then(run)
      .then(
        () => finish(true),
        () => finish(false),
      );
    cached = promise.then((ok) => {
      if (!ok) console.warn(`Readiness check failed for ${name}.`);
      return ok;
    });
    return cached;
  };
}

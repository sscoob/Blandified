// Warm one route per idle turn. A failed speculative import must not block navigation.
export function prefetchOnIdle(loaders: readonly (() => Promise<unknown>)[]) {
  let index = 0;
  let stopped = false;
  let cancel = () => {};
  function schedule() {
    const load = loaders[index++];
    if (stopped || !load) return;
    const run = () => {
      if (!stopped) void load().then(schedule, schedule);
    };
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 1800 });
      cancel = () => window.cancelIdleCallback(id);
    } else {
      const id = window.setTimeout(run, 350);
      cancel = () => window.clearTimeout(id);
    }
  }
  schedule();
  return () => {
    stopped = true;
    cancel();
  };
}

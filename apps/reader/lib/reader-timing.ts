// Absolute timestamps keep parallel reads on the same timeline.
export function timed<T>(phase: string, operation: PromiseLike<T>): Promise<T> {
  const end = startTiming(phase);
  return Promise.resolve(operation).finally(end);
}

export function startTiming(phase: string) {
  if (process.env.READER_TIMINGS !== "1") return () => {};
  const start = performance.now();
  return () =>
    console.info(
      JSON.stringify({
        phase,
        start: performance.timeOrigin + start,
        duration: performance.now() - start,
      }),
    );
}

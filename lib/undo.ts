// Deletes wait until the Undo toast (5 s) is gone, so Undo never has to rebuild a deleted record.

/** Runs `run` after the undo window unless the returned cancel function is called first. */
export function afterUndoWindow(run: () => Promise<unknown> | void, onError?: (e: unknown) => void, ms = 5500) {
  const t = setTimeout(() => {
    Promise.resolve()
      .then(run)
      .catch((e) => {
        console.error(e);
        onError?.(e);
      });
  }, ms);
  return () => clearTimeout(t);
}

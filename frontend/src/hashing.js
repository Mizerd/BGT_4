export const MAX_FILE_BYTES = 100 * 1024 * 1024;
export async function sha256File(file) {
  if (!file) throw new Error('Choose a file.');
  if (file.size > MAX_FILE_BYTES)
    throw new Error('The file is larger than 100 MiB.');
  const bytes = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return (
    '0x' +
    [...new Uint8Array(bytes)]
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
  );
}
// Only the latest request may apply its result or error; superseded or cancelled ones resolve to null.
export function latestOnly() {
  let latest = 0,
    pending = false;
  return {
    get pending() {
      return pending;
    },
    cancel() {
      latest++;
      pending = false;
    },
    async run(task) {
      const id = ++latest;
      pending = true;
      try {
        const value = await task();
        return id === latest
          ? {
              value,
            }
          : null;
      } catch (error) {
        if (id === latest) throw error;
        return null;
      } finally {
        if (id === latest) pending = false;
      }
    },
  };
}

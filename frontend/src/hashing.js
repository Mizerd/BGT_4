export const MAX_FILE_BYTES = 100 * 1024 * 1024;

export async function sha256File(file) {
  if (!file) throw new Error('Choose a file.');
  if (file.size > MAX_FILE_BYTES) throw new Error('The file is larger than 100 MiB.');
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return '0x' + [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

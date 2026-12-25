/** User-initiated file actions only. No upload, no file handle retained. */
export const BACKUP_BYTE_LIMIT = 2_000_000;

export function backupFilename(now = new Date()): string {
  return 'midway-vault-backup-' + now.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z.json';
}

export function readBackup(file: File): Promise<string> {
  if (file.size > BACKUP_BYTE_LIMIT) return Promise.reject(new Error('TOO_LARGE'));
  if (file.size === 0) return Promise.reject(new Error('EMPTY'));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = reader.onabort = () => reject(new Error('READ_FAILED'));
    reader.onload = () => {
      const raw = String(reader.result ?? '').trim();
      if (!raw.startsWith('{')) return reject(new Error('NOT_JSON'));
      resolve(raw);
    };
    reader.readAsText(file, 'utf-8');
  });
}

export function downloadBackup(json: string): void {
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = backupFilename();
    link.rel = 'noopener';
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    // WebKit can start reading a blob after the event handler returns.
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }
}

export function shareableBackup(json: string): File | null {
  try {
    if (!navigator.canShare || !navigator.share) return null;
    const file = new File([json], backupFilename(), { type: 'application/json' });
    return navigator.canShare({ files: [file] }) ? file : null;
  } catch { return null; }
}

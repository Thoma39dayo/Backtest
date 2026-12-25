import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { resolve } from 'node:path';
export function localPath(raw, platform = process.platform) {
  const unquoted = raw.trim().replace(/^(['"])(.*)\1$/, '$2');
  if (platform === 'win32') return unquoted;
  return unquoted.replace(/\\([ ()])/g, '$1').replace(/^~\//, homedir() + '/');
}
export function opener(platform = process.platform) {
  return platform === 'win32' ? 'explorer.exe' : platform === 'darwin' ? 'open' : 'xdg-open';
}
export function showReport(path, open) {
  console.log('Report:', resolve(path));
  if (open)
    spawn(opener(), [resolve(path)], { stdio: 'ignore', shell: false }).on('error', () =>
      console.warn('請手動開啟上述 HTML 檔案。'),
    );
}

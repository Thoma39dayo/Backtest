// This script ships with each independently published template.
'use strict';

const { execFileSync } = require('node:child_process');
const { existsSync, lstatSync } = require('node:fs');

// Opt in only when the sandbox supplies a valid whole-MiB limit. Skip Git entirely otherwise.
const limitMiB = process.env.MIAODA_GIT_MAX_FILE_MIB;
if (!limitMiB || !/^[1-9]\d*$/.test(limitMiB)) return;
const LIMIT = Number(limitMiB) * 1024 * 1024;
if (!Number.isSafeInteger(LIMIT)) return;

function git(args, input, encoding = 'utf8') {
  return execFileSync('git', args, {
    encoding,
    input,
    maxBuffer: 32 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' },
  });
}

function getStagedFiles(replacedPaths) {
  const entries = git([
    'diff', '--cached', '--raw', '-z', '--no-renames', '--no-abbrev',
    '--ita-invisible-in-index', '--diff-filter=AMT', '--',
  ], undefined, 'latin1').split('\0');
  const files = [];
  for (let index = 0; index < entries.length - 1; index += 2) {
    const [, mode, , objectId] = entries[index].split(' ');
    const rawPath = entries[index + 1];
    if (mode.startsWith('100') && !replacedPaths.has(rawPath)) {
      files.push({ rawPath, objectId });
    }
  }
  return files;
}

function checkStagedFiles(replacedPaths) {
  const files = getStagedFiles(replacedPaths);
  if (!files.length) return [];
  const ids = [...new Set(files.map(file => file.objectId))];
  const sizes = new Map();
  for (const entry of git(['cat-file', '--batch-check'], ids.join('\n') + '\n').trimEnd().split('\n')) {
    const [objectId, type, size] = entry.split(' ');
    if (type !== 'blob' || !/^\d+$/.test(size)) {
      throw new Error(`无法读取暂存对象 ${objectId} 的大小`);
    }
    sizes.set(objectId, Number(size));
  }
  return files.flatMap(({ rawPath, objectId }) => {
    const size = sizes.get(objectId);
    if (size === undefined) throw new Error(`缺少暂存对象 ${objectId} 的大小`);
    return size > LIMIT ? [{ path: Buffer.from(rawPath, 'latin1').toString('utf8'), size }] : [];
  });
}

function getWorktreeSize(pathBytes) {
  try {
    // Git does not stage files through symlinks, but lstat follows symlinked parents.
    for (let end = pathBytes.indexOf('/'); end !== -1; end = pathBytes.indexOf('/', end + 1)) {
      const parent = lstatSync(pathBytes.subarray(0, end), { throwIfNoEntry: false });
      if (!parent?.isDirectory()) return 0;
    }
    const info = lstatSync(pathBytes, { throwIfNoEntry: false });
    return info?.isFile() ? info.size : 0;
  } catch (error) {
    if (error.code === 'ENOTDIR') return 0;
    throw error;
  }
}

function checkWorktreeFiles(replacedPaths) {
  const oversized = new Map();
  for (const rawPath of replacedPaths) {
    const size = getWorktreeSize(Buffer.from(rawPath, 'latin1'));
    if (size > LIMIT) oversized.set(rawPath, size);
  }
  if (oversized.size === 0) return [];

  // Clean filters (including Git LFS) and text normalization can shrink a working-tree file.
  // Leave these paths to lint, which can see the blob Git actually stages.
  if (git(['config', '--default', 'false', '--get', 'core.autocrlf']).trim() !== 'false') return [];
  const attrs = git(
    ['check-attr', '-z', '--stdin', 'filter', 'text', 'eol', 'crlf', 'working-tree-encoding', 'ident'],
    Buffer.from([...oversized.keys()].join('\0') + '\0', 'latin1'),
    'latin1',
  ).split('\0');
  for (let index = 0; index < attrs.length - 1; index += 3) {
    if (attrs[index + 2] !== 'unspecified' && attrs[index + 2] !== 'unset') oversized.delete(attrs[index]);
  }

  return [...oversized].map(([rawPath, size]) => ({ path: Buffer.from(rawPath, 'latin1').toString('utf8'), size }));
}

function checkBeforeStaging(pathArgument) {
  const paths = JSON.parse(Buffer.from(pathArgument, 'base64url').toString('utf8'));
  if (!Array.isArray(paths) || paths.some(path => typeof path !== 'string')) throw new Error('无效的提交路径');

  const replacedPaths = new Set(git(
    ['ls-files', '--modified', '--deleted', '--others', '--exclude-standard', '-z', '--', ...(paths.length ? paths : ['.'])],
    undefined,
    'latin1',
  ).split('\0').filter(Boolean));
  return [...checkStagedFiles(replacedPaths), ...checkWorktreeFiles(replacedPaths)];
}

try {
  const inGitWorkspace = existsSync('.git') || process.env.GIT_DIR || process.env.GIT_INDEX_FILE;
  let oversized = [];
  if (inGitWorkspace) {
    oversized = process.argv[2] === '--preflight'
      ? checkBeforeStaging(process.argv[3])
      : checkStagedFiles(new Set());
  }
  if (oversized.length) {
    console.error(`[FILE_TOO_LARGE] ${oversized.length} 个文件超过 Git 提交的单文件上限 ${limitMiB} MiB（${LIMIT} 字节）。可以使用妙搭的「文件」功能存储这些资源。`);
    for (const file of oversized) console.error(`[FILE_TOO_LARGE] ${JSON.stringify({ ...file, limitBytes: LIMIT })}`);
    process.exitCode = 1;
  }
} catch (error) {
  console.error(`[FILE_SIZE_CHECK_FAILED] ${error.message}`);
  process.exitCode = 2;
}

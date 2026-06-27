/**
 * Replace backslashes with forward slashes, remove leading slash,
 * remove duplicate slashes, and remove trailing slash.
 */
export const normalizePath = (path) => {
  if (!path) return '';
  let normalized = path.replace(/\\/g, '/'); // backslash -> forward slash
  normalized = normalized.replace(/^\/+/, ''); // remove leading slash
  normalized = normalized.replace(/\/+/g, '/'); // remove duplicate slashes
  normalized = normalized.replace(/\/+$/, ''); // remove trailing slash
  return normalized;
};

/**
 * Returns the parent directory path.
 * For "src/App.jsx" -> "src"
 * For "src/components" -> "src"
 * For "index.js" -> ""
 */
export const getParentPath = (path) => {
  const normalized = normalizePath(path);
  if (!normalized) return '';
  const parts = normalized.split('/');
  if (parts.length <= 1) return '';
  return parts.slice(0, -1).join('/');
};

/**
 * Joins a base and child path and normalizes the result.
 */
export const joinPath = (base, child) => {
  const normalizedBase = normalizePath(base);
  const normalizedChild = normalizePath(child);
  if (!normalizedBase) return normalizedChild;
  if (!normalizedChild) return normalizedBase;
  return normalizePath(`${normalizedBase}/${normalizedChild}`);
};

/**
 * Returns the last segment of the path.
 */
export const getFileName = (path) => {
  const normalized = normalizePath(path);
  if (!normalized) return '';
  const parts = normalized.split('/');
  return parts[parts.length - 1];
};

/**
 * Treat paths with an extension as files.
 * Example: App.jsx, index.js, package.json are files.
 * Folder paths usually do not have extensions.
 */
export const isProbablyFile = (path) => {
  const name = getFileName(path);
  return name.includes('.') && !name.startsWith('.');
};

/**
 * Validates path input according to specifications:
 * - Must not be empty.
 * - Must not contain "..".
 * - Must not be an absolute path (starts with C: or / etc).
 * - Must not start with "/".
 */
export const validatePath = (path) => {
  if (!path || path.trim() === '') {
    alert('Path cannot be empty.');
    return false;
  }
  if (path.includes('..')) {
    alert('Path cannot contain "..".');
    return false;
  }
  if (path.startsWith('/') || path.includes(':')) {
    alert('Absolute paths or paths starting with "/" are not allowed.');
    return false;
  }
  return true;
};

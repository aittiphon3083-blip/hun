export function getAppBasePath(): string {
  const raw = import.meta.env.BASE_URL || '/';
  return raw.endsWith('/') ? raw : `${raw}/`;
}

export function appPath(relativePath: string): string {
  const clean = relativePath.replace(/^\/+/, '');
  return `${getAppBasePath()}${clean}`;
}

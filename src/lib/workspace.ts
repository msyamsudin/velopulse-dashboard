import { readPublicSupabaseConfig } from './config-helper';

/**
 * Identitas workspace data lokal di browser.
 *
 * - `local`: profil dan latihan yang direkam tanpa Supabase.
 * - `cloud`: cache browser untuk satu akun di satu proyek Supabase. Data
 *   lokal dan data tiap akun cloud tidak boleh saling menimpa.
 *
 * Kunci localStorage/IndexedDB lama (tanpa prefix cloud) tetap menjadi milik
 * workspace lokal, sehingga data yang sudah ada di browser tidak hilang saat
 * pemisahan ini diperkenalkan.
 */
export type WorkspaceIdentity =
  | { kind: 'local'; id: 'local' }
  | { kind: 'cloud'; id: string; userId: string };

export const LOCAL_WORKSPACE: WorkspaceIdentity = { kind: 'local', id: 'local' };

const CLOUD_KEY_PREFIX = 'velopulse_cloud_';

let activeWorkspace: WorkspaceIdentity = LOCAL_WORKSPACE;
let workspaceRevision = 0;
const listeners = new Set<() => void>();

const sanitizeSegment = (value: string) => {
  const sanitized = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return sanitized || 'unknown';
};

const resolveProjectHost = (projectUrl?: string | null): string => {
  const url = projectUrl === undefined ? readPublicSupabaseConfig()?.url : projectUrl;
  if (!url) return 'cloud';
  try {
    return new URL(url).hostname;
  } catch {
    return 'cloud';
  }
};

export const createCloudWorkspace = (
  userId: string,
  projectUrl?: string | null
): WorkspaceIdentity => {
  const host = sanitizeSegment(resolveProjectHost(projectUrl));
  const user = sanitizeSegment(userId);
  return { kind: 'cloud', id: `${host}__${user}`, userId };
};

const emitWorkspaceChange = () => {
  workspaceRevision += 1;
  listeners.forEach(listener => listener());
};

const setActiveWorkspace = (next: WorkspaceIdentity) => {
  if (activeWorkspace.kind === next.kind && activeWorkspace.id === next.id) return;
  activeWorkspace = next;
  emitWorkspaceChange();
};

export const getActiveWorkspace = (): WorkspaceIdentity => activeWorkspace;

export const isCloudWorkspace = () => activeWorkspace.kind === 'cloud';

export const activateLocalWorkspace = (): void => {
  setActiveWorkspace(LOCAL_WORKSPACE);
};

export const activateCloudWorkspace = (userId: string, projectUrl?: string | null): void => {
  if (!userId) {
    activateLocalWorkspace();
    return;
  }
  setActiveWorkspace(createCloudWorkspace(userId, projectUrl));
};

export const getWorkspaceRevision = () => workspaceRevision;

export const subscribeWorkspace = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/**
 * Kunci penyimpanan untuk workspace aktif (atau workspace yang diberikan).
 * Workspace lokal memakai kunci lama apa adanya; workspace cloud memakai
 * namespace `velopulse_cloud_<scope>__<nama>`.
 */
export const workspaceStorageKey = (
  baseKey: string,
  workspace: WorkspaceIdentity = activeWorkspace
): string => {
  if (workspace.kind === 'local') return baseKey;
  const suffix = baseKey.replace(/^velopulse[-_]/, '');
  return `${CLOUD_KEY_PREFIX}${workspace.id}__${suffix}`;
};

export const isCloudWorkspaceStorageKey = (key: string) =>
  key.startsWith(CLOUD_KEY_PREFIX);

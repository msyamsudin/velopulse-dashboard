import { useSyncExternalStore } from 'react';
import {
  getActiveWorkspace,
  getWorkspaceRevision,
  subscribeWorkspace,
} from '@/lib/workspace';

export const useWorkspaceRevision = () =>
  useSyncExternalStore(subscribeWorkspace, getWorkspaceRevision, getWorkspaceRevision);

export const useActiveWorkspace = () =>
  useSyncExternalStore(subscribeWorkspace, getActiveWorkspace, getActiveWorkspace);

export const useIsCloudWorkspace = () => useActiveWorkspace().kind === 'cloud';

import { useCallback, useEffect, useState } from 'react';
import { driveBackupStatus, isStale, type DriveBackupStatus } from '../backup/driveBackup';

export interface DriveBackup {
  /** Null while it cannot be known. */
  readonly status: DriveBackupStatus | null;
  readonly checking: boolean;
  readonly stale: boolean;
  readonly refresh: () => Promise<void>;
}

/** Looks again when the page is returned to, since the script runs in another tab. */
export function useDriveBackup(): DriveBackup {
  const [found, setFound] = useState<{ status: DriveBackupStatus | null; stale: boolean } | null>(
    null
  );
  const refresh = useCallback(async () => {
    const status = await driveBackupStatus();
    setFound({ status, stale: status !== null && isStale(status, Date.now()) });
  }, []);
  useEffect(() => {
    const look = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    look();
    document.addEventListener('visibilitychange', look);
    window.addEventListener('focus', look);
    return () => {
      document.removeEventListener('visibilitychange', look);
      window.removeEventListener('focus', look);
    };
  }, [refresh]);
  return {
    status: found?.status ?? null,
    checking: found === null,
    stale: found?.stale ?? false,
    refresh,
  };
}

import { Database } from 'lucide-react';
import { forwardRef } from 'react';
import { t } from '../../../locales';
import { useAppStore } from '../../../state/appStore';
import { CloudSyncSettingsPanel } from '../CloudSyncSettingsPanel';
import { SettingsBackupPanel } from '../library/SettingsBackupPanel';
import { SettingsGroup } from './SettingsGroup';

/** "Dữ liệu & Đồng bộ": optional Google sync, backup/restore and diagnostics. */
export const DataSyncSection = forwardRef<HTMLButtonElement>(
  function DataSyncSection(_props, exportBtnRef) {
    const signedIn = useAppStore((s) => s.googleAuthStatus === 'signed_in');
    return (
      <SettingsGroup
        id="data"
        icon={Database}
        summary={t(signedIn ? 'uxSettings.summary.dataSignedIn' : 'uxSettings.summary.dataLocal')}
        title={t('uxSettings.groups.data.title')}
        description={t('uxSettings.groups.data.desc')}
      >
        <div className="flex flex-col gap-5 [&>*+*]:border-t [&>*+*]:border-[var(--border-subtle)] [&>*+*]:pt-5">
          <CloudSyncSettingsPanel />
          <SettingsBackupPanel ref={exportBtnRef} />
        </div>
      </SettingsGroup>
    );
  },
);

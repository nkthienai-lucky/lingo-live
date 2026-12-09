import { forwardRef } from 'react';
import { t } from '../../../locales';
import { CloudSyncSettingsPanel } from '../CloudSyncSettingsPanel';
import { SettingsBackupPanel } from '../library/SettingsBackupPanel';
import { SettingsGroup } from './SettingsGroup';

/** "Dữ liệu & Đồng bộ": optional Google sync, backup/restore and diagnostics. */
export const DataSyncSection = forwardRef<HTMLButtonElement>(
  function DataSyncSection(_props, exportBtnRef) {
    return (
      <SettingsGroup
        id="data"
        title={t('uxSettings.groups.data.title')}
        description={t('uxSettings.groups.data.desc')}
      >
        <CloudSyncSettingsPanel />
        <SettingsBackupPanel ref={exportBtnRef} />
      </SettingsGroup>
    );
  },
);

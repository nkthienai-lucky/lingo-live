import type { AudioEngineAdapter } from '../audio/AudioEngineAdapter';
import type {
  ApiKeyProfile,
  AppSettings,
  BackupExportPayload,
  CustomScenarioRecord,
  LanguageCode,
  MistakeEntry,
  PhrasebookEntry,
  SessionRecord,
  SyncEntityEnvelope,
  TurnAudioBlob,
} from './types';

/**
 * Platform-agnostic secure key & secret storage port (`SPEC-API-01` §4.1).
 * Web wraps keys via WebCrypto AES-GCM; Native uses Keychain / Keystore / Keyring.
 */
export interface SecureKeyStorageAdapter {
  saveKey(profile: ApiKeyProfile): Promise<void>;
  getActiveKey(): Promise<{ profile: ApiKeyProfile; rawApiKey: string } | null>;
  listKeys(): Promise<ApiKeyProfile[]>;
  setActiveKey(id: string): Promise<void>;
  deleteKey(id: string): Promise<void>;
  exportRawKeys(): Promise<Array<ApiKeyProfile & { rawApiKey: string }>>;
  importRawKeys(items: Array<ApiKeyProfile & { rawApiKey: string }>): Promise<void>;
  saveLocalSecret(slot: 'sync_token', plaintext: string): Promise<void>;
  getLocalSecret(slot: 'sync_token'): Promise<string | null>;
  deleteLocalSecret(slot: 'sync_token'): Promise<void>;
  getVaultRevision?(): Promise<number>;
}

/**
 * Platform-agnostic local database port (`SPEC-API-01` §4.1).
 * Implemented by IndexedDbAdapter (Web/PWA/Tauri) and SQLite + Filesystem (Capacitor M3).
 */
export interface LocalDbAdapter {
  open(): Promise<{ mode: 'normal' | 'versionless_fallback' }>;
  getSettings(): Promise<AppSettings>;
  saveSettings(next: AppSettings): Promise<void>;
  saveSessionWithAudio(
    session: SessionRecord,
    wavBlobs: TurnAudioBlob[],
  ): Promise<{ evictedCount: number; freedBytes: number }>;
  listSessions(limit?: number): Promise<SessionRecord[]>;
  getAudioBlob(blobId: string): Promise<TurnAudioBlob | null>;
  enforceAudioFifo(): Promise<{ evictedCount: number; freedBytes: number }>;
  listMistakes(language?: LanguageCode): Promise<MistakeEntry[]>;
  upsertMistakes(entries: MistakeEntry[]): Promise<void>;
  listPhrasebook(language?: LanguageCode): Promise<PhrasebookEntry[]>;
  savePhrase(entry: PhrasebookEntry): Promise<void>;
  listCustomScenarios(): Promise<CustomScenarioRecord[]>;
  saveCustomScenario(record: CustomScenarioRecord): Promise<void>;
  importBackupSnapshot(
    payload: Pick<
      BackupExportPayload,
      'settings' | 'sessions' | 'mistakes' | 'phrasebook' | 'customScenarios'
    >,
  ): Promise<void>;
  /**
   * Deletes every locally stored session, WAV, mistake, phrase, custom scenario, setting and sync
   * cursor ("Xóa toàn bộ dữ liệu" Danger Zone, `UX-NAV-47`). API keys are removed via
   * `SecureKeyStorageAdapter`. Callers must have verified `SessionState ∈ {Idle, Debrief}` (`BR-31`).
   */
  eraseAllData?(): Promise<void>;
  getChangesSince(sinceUpdatedAt: number): Promise<SyncEntityEnvelope[]>;
  applySyncBatch(
    envelopes: SyncEntityEnvelope[],
  ): Promise<{ appliedCount: number; lwwConflicts: number }>;
}

/**
 * Optional Cloudflare D1 delta-JSON sync port (`SPEC-API-01` §4.1, `ADR-005`).
 */
export interface CloudSyncAdapter {
  syncDelta(options?: {
    passphrase?: string;
    useSessionCookie?: boolean;
    includeApiKeys?: boolean;
    /** Overrides whether this run pushes the encrypted key vault (default: the `syncIncludeApiKeys` setting). */
    pushApiKeys?: boolean;
    /** Re-encrypts and pushes the vault even when no key changed (new passphrase / migration). */
    forceVaultPush?: boolean;
    /** Background sync: a vault that no longer opens with this passphrase is reported, not thrown. */
    lenientVault?: boolean;
    /** Decrypt the pending vault and report ids/labels only (`vaultPreview`) without importing it. */
    vaultDryRun?: boolean;
    /** Ignore the saved cursor and read everything again (finds a vault the cursor already passed). */
    fullPull?: boolean;
  }): Promise<{
    pushed: number;
    pulled: number;
    lwwConflicts: number;
    vaultPendingPassphrase?: boolean;
    vaultUnlocked?: boolean;
    vaultDecryptFailed?: boolean;
    vaultRemoved?: boolean;
    vaultPreview?: Array<{ id: string; label: string }>;
  }>;
  /** Overwrites the server copy of the key vault with a tombstone (user turned key sync off). */
  removeRemoteVault?(options?: { useSessionCookie?: boolean }): Promise<void>;
  testConnection(options?: { useSessionCookie?: boolean }): Promise<{
    ok: boolean;
    serverTime?: number;
  }>;
  getLastStatus(): { lastSyncedAt: number | null; lastErrorCode?: string };
  /** Forgets in-memory push watermarks / pending vault envelope after "erase all local data". */
  resetLocalState?(): void;
}

/**
 * Push-to-Talk global shortcut port (Web keyboard fallback or Tauri global-shortcut plugin).
 */
export interface GlobalHotkeyAdapter {
  registerPttToggle(shortcut: string, onToggle: () => void): Promise<() => Promise<void> | void>;
  unregisterAll(): Promise<void>;
}

/** Supported build/runtime target platforms for adapter composition. */
export type PlatformTarget = 'web' | 'capacitor' | 'tauri';

/** Unified platform adapter bundle wired at app startup via `createPlatformAdapters()`. */
export interface PlatformAdapters {
  target: PlatformTarget;
  audio: AudioEngineAdapter;
  localDb: LocalDbAdapter;
  keyStorage: SecureKeyStorageAdapter;
  cloudSync: CloudSyncAdapter;
  hotkey?: GlobalHotkeyAdapter;
}

import { createAppError, LingoAppError } from '../../core/errors/AppError';
import type { SecureKeyStorageAdapter } from '../../core/storage/ports';
import type { ApiKeyProfile } from '../../core/storage/types';

export interface AsyncKvSecretDriver {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

const KEY_PROFILES_META = 'lingo_live:key_profiles_v1';
const KEY_REVISION = 'lingo_live:vault_revision_v1';
const KEY_SECRET_PREFIX = 'lingo_live:key_secret:';
const LOCAL_SECRET_SYNC_TOKEN = 'lingo_live:local_secret:sync_token';
const REDACTED_STORED_PLACEHOLDER = '[NATIVE_KEYSTORE]';

function sanitizeStoredProfile(profile: ApiKeyProfile): ApiKeyProfile {
  return {
    id: profile.id,
    label: profile.label,
    apiKey: REDACTED_STORED_PLACEHOLDER,
    isActive: profile.isActive,
    discoveredLiveModels: [...profile.discoveredLiveModels],
    discoveredEvalModels: [...profile.discoveredEvalModels],
    ...(Array.isArray(profile.discoveredTranslateModels)
      ? { discoveredTranslateModels: [...profile.discoveredTranslateModels] }
      : {}),
    updatedAt: profile.updatedAt,
    ...(profile.lastError !== undefined ? { lastError: profile.lastError } : {}),
  };
}

function mapVaultError(err: unknown): never {
  if (err instanceof LingoAppError) {
    throw err;
  }
  throw createAppError('LL-AUTH-104');
}

/**
 * Shared native `SecureKeyStorageAdapter` core over any 3-method OS secret store
 * (iOS Keychain, Android KeyStore, Tauri OS Keyring) mapping errors to `LL-AUTH-104`.
 */
export class KvSecretVault implements SecureKeyStorageAdapter {
  private readonly driver: AsyncKvSecretDriver;
  private writeLock: Promise<void> = Promise.resolve();

  constructor(driver: AsyncKvSecretDriver) {
    this.driver = driver;
  }

  private runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.writeLock.then(fn, fn);
    this.writeLock = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }

  private async readProfiles(): Promise<ApiKeyProfile[]> {
    try {
      const raw = await this.driver.get(KEY_PROFILES_META);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw) as unknown;
      if (!Array.isArray(parsed)) {
        return [];
      }
      return (parsed as ApiKeyProfile[])
        .map(sanitizeStoredProfile)
        .sort((a, b) => a.updatedAt - b.updatedAt);
    } catch (err) {
      mapVaultError(err);
    }
  }

  private async writeProfiles(profiles: ApiKeyProfile[]): Promise<void> {
    try {
      await this.driver.set(KEY_PROFILES_META, JSON.stringify(profiles.map(sanitizeStoredProfile)));
    } catch (err) {
      mapVaultError(err);
    }
  }

  private async bumpVaultRevision(): Promise<number> {
    try {
      const current = await this.getVaultRevision();
      const next = Math.max(Date.now(), current + 1);
      await this.driver.set(KEY_REVISION, String(next));
      return next;
    } catch (err) {
      mapVaultError(err);
    }
  }

  async getVaultRevision(): Promise<number> {
    try {
      const raw = await this.driver.get(KEY_REVISION);
      if (!raw) {
        return 0;
      }
      const parsed = Number(raw);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch (err) {
      mapVaultError(err);
    }
  }

  async saveKey(profile: ApiKeyProfile): Promise<void> {
    return this.runExclusive(async () => {
      try {
        await this.driver.set(`${KEY_SECRET_PREFIX}${profile.id}`, profile.apiKey);

        const existing = await this.readProfiles();
        const now = Date.now();
        const filtered = existing
          .filter((item) => item.id !== profile.id)
          .map((item) =>
            profile.isActive && item.isActive ? { ...item, isActive: false, updatedAt: now } : item,
          );
        filtered.push(sanitizeStoredProfile(profile));
        await this.writeProfiles(filtered);
        await this.bumpVaultRevision();
      } catch (err) {
        mapVaultError(err);
      }
    });
  }

  async listKeys(): Promise<ApiKeyProfile[]> {
    return this.readProfiles();
  }

  async getActiveKey(): Promise<{ profile: ApiKeyProfile; rawApiKey: string } | null> {
    const profiles = await this.readProfiles();
    const active = profiles.find((item) => item.isActive);
    if (!active) {
      return null;
    }

    try {
      const rawApiKey = await this.driver.get(`${KEY_SECRET_PREFIX}${active.id}`);
      if (!rawApiKey) {
        throw createAppError('LL-AUTH-104');
      }
      return {
        profile: active,
        rawApiKey,
      };
    } catch (err) {
      mapVaultError(err);
    }
  }

  async setActiveKey(id: string): Promise<void> {
    return this.runExclusive(async () => {
      const profiles = await this.readProfiles();
      if (!profiles.some((item) => item.id === id)) {
        throw createAppError('LL-AUTH-101');
      }

      const now = Date.now();
      const updated = profiles.map((item) => {
        const nextIsActive = item.id === id;
        return item.isActive === nextIsActive
          ? item
          : { ...item, isActive: nextIsActive, updatedAt: now };
      });
      await this.writeProfiles(updated);
      await this.bumpVaultRevision();
    });
  }

  async deleteKey(id: string): Promise<void> {
    return this.runExclusive(async () => {
      try {
        const profiles = await this.readProfiles();
        const target = profiles.find((item) => item.id === id);
        if (!target) {
          return;
        }

        await this.driver.remove(`${KEY_SECRET_PREFIX}${id}`);
        const remaining = profiles.filter((item) => item.id !== id);

        if (target.isActive && remaining.length > 0 && !remaining.some((item) => item.isActive)) {
          const [newest] = [...remaining].sort((a, b) => b.updatedAt - a.updatedAt);
          const now = Date.now();
          for (let i = 0; i < remaining.length; i += 1) {
            if (remaining[i].id === newest.id) {
              remaining[i] = { ...remaining[i], isActive: true, updatedAt: now };
            }
          }
        }

        await this.writeProfiles(remaining);
        await this.bumpVaultRevision();
      } catch (err) {
        mapVaultError(err);
      }
    });
  }

  async exportRawKeys(): Promise<Array<ApiKeyProfile & { rawApiKey: string }>> {
    const profiles = await this.readProfiles();
    const out: Array<ApiKeyProfile & { rawApiKey: string }> = [];
    for (const profile of profiles) {
      try {
        const rawApiKey = await this.driver.get(`${KEY_SECRET_PREFIX}${profile.id}`);
        if (!rawApiKey) {
          throw createAppError('LL-AUTH-104');
        }
        out.push({
          ...profile,
          rawApiKey,
        });
      } catch (err) {
        mapVaultError(err);
      }
    }
    return out;
  }

  async importRawKeys(items: Array<ApiKeyProfile & { rawApiKey: string }>): Promise<void> {
    return this.runExclusive(async () => {
      try {
        const previous = await this.readProfiles();
        const nextIds = new Set(items.map((item) => item.id));
        for (const oldItem of previous) {
          if (!nextIds.has(oldItem.id)) {
            await this.driver.remove(`${KEY_SECRET_PREFIX}${oldItem.id}`);
          }
        }

        let lastActiveIndex = -1;
        for (let i = 0; i < items.length; i += 1) {
          if (items[i].isActive) {
            lastActiveIndex = i;
          }
        }

        const nextProfiles: ApiKeyProfile[] = [];
        for (let i = 0; i < items.length; i += 1) {
          const item = items[i];
          const rawSecret = item.rawApiKey ?? item.apiKey;
          await this.driver.set(`${KEY_SECRET_PREFIX}${item.id}`, rawSecret);
          nextProfiles.push(
            sanitizeStoredProfile({
              ...item,
              isActive: lastActiveIndex === -1 ? false : i === lastActiveIndex,
            }),
          );
        }

        await this.writeProfiles(nextProfiles);
        await this.bumpVaultRevision();
      } catch (err) {
        mapVaultError(err);
      }
    });
  }

  async saveLocalSecret(slot: 'sync_token', plaintext: string): Promise<void> {
    if (slot !== 'sync_token') {
      throw createAppError('LL-AUTH-104');
    }
    try {
      await this.driver.set(LOCAL_SECRET_SYNC_TOKEN, plaintext);
    } catch (err) {
      mapVaultError(err);
    }
  }

  async getLocalSecret(slot: 'sync_token'): Promise<string | null> {
    if (slot !== 'sync_token') {
      throw createAppError('LL-AUTH-104');
    }
    try {
      return await this.driver.get(LOCAL_SECRET_SYNC_TOKEN);
    } catch (err) {
      mapVaultError(err);
    }
  }

  async deleteLocalSecret(slot: 'sync_token'): Promise<void> {
    if (slot !== 'sync_token') {
      throw createAppError('LL-AUTH-104');
    }
    try {
      await this.driver.remove(LOCAL_SECRET_SYNC_TOKEN);
    } catch (err) {
      mapVaultError(err);
    }
  }
}

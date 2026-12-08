import type { Db } from '@/lib/db';
import { DEFAULT_SETTINGS, type SettingKey, type SettingValue } from '@/lib/settings-defaults';

/** A business rule from the Setting table, falling back to the built-in default. */
export async function getSetting<K extends SettingKey>(db: Db, key: K): Promise<SettingValue<K>> {
  const row = await db.setting.findUnique({ where: { key } });
  return (row?.value as SettingValue<K> | undefined) ?? DEFAULT_SETTINGS[key];
}

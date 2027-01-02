import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';

function getVaultKey(): Buffer {
  const secret =
    process.env.PASSWORD_VAULT_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    'campus-ceci-default-vault-key';

  return createHash('sha256').update(secret).digest();
}

export function encryptPassword(plain: string): string {
  const key = getVaultKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptPassword(encoded: string): string | null {
  try {
    const parts = encoded.split(':');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const key = getVaultKey();
    const iv = Buffer.from(ivB64, 'base64');
    const tag = Buffer.from(tagB64, 'base64');
    const data = Buffer.from(dataB64, 'base64');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export async function savePasswordToVault(
  db: SupabaseClient,
  userId: string,
  plainPassword: string,
  updatedBy: string
): Promise<void> {
  const encrypted = encryptPassword(plainPassword);
  await db.from('user_password_vault').upsert(
    {
      user_id: userId,
      encrypted_password: encrypted,
      updated_by: updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
}

export async function getPasswordFromVault(
  db: SupabaseClient,
  userId: string
): Promise<{ password: string | null; updatedAt: string | null }> {
  const { data } = await db
    .from('user_password_vault')
    .select('encrypted_password, updated_at')
    .eq('user_id', userId)
    .maybeSingle<{ encrypted_password: string; updated_at: string }>();

  if (!data?.encrypted_password) {
    return { password: null, updatedAt: null };
  }

  return {
    password: decryptPassword(data.encrypted_password),
    updatedAt: data.updated_at ?? null,
  };
}

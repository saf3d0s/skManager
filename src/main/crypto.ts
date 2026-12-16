import { safeStorage } from 'electron';

export async function encryptSecret(plain: string): Promise<string> {
  if (await safeStorage.isAsyncEncryptionAvailable()) {
    const encrypted = await safeStorage.encryptStringAsync(plain);
    return 'enc:' + encrypted.toString('base64');
  }
  console.warn('[crypto] 系统安全存储不可用，使用本地编码回退');
  return 'plain:' + Buffer.from(plain, 'utf8').toString('base64');
}

export async function decryptSecret(payload: string): Promise<string> {
  if (payload.startsWith('enc:')) {
    const buf = Buffer.from(payload.slice(4), 'base64');
    const { result } = await safeStorage.decryptStringAsync(buf);
    return result;
  }
  if (payload.startsWith('plain:')) {
    return Buffer.from(payload.slice(6), 'base64').toString('utf8');
  }
  throw new Error('无法解析已保存的密钥');
}

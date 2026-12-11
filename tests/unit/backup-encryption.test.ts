import { describe, expect, it } from 'vitest';
import {
  decryptBackupBuffer,
  encryptBackupBuffer,
  parseBackupEncryptionKey,
} from '../../scripts/backup-common';

describe('backup encryption', () => {
  const hexKey = '0123456789abcdef'.repeat(4);
  const key = parseBackupEncryptionKey(hexKey)!;

  it('accepts hexadecimal and base64 keys', () => {
    expect(parseBackupEncryptionKey(undefined)).toBeNull();
    expect(parseBackupEncryptionKey(hexKey)).toEqual(key);
    expect(parseBackupEncryptionKey(key.toString('base64'))).toEqual(key);
  });

  it('rejects invalid key formats', () => {
    expect(() => parseBackupEncryptionKey('invalid')).toThrow(
      /32 bytes/
    );
  });

  it('encrypts and decrypts backup bytes', () => {
    const original = Buffer.from('backup-data');
    const encrypted = encryptBackupBuffer(original, key);

    expect(encrypted).not.toEqual(original);
    expect(decryptBackupBuffer(encrypted, key)).toEqual(original);
    expect(decryptBackupBuffer(original, key)).toEqual(original);
  });

  it('rejects encrypted backups without a valid key', () => {
    const encrypted = encryptBackupBuffer(Buffer.from('backup-data'), key);

    expect(() => decryptBackupBuffer(encrypted, null)).toThrow(
      /falta BACKUP_ENCRYPTION_KEY/
    );
    expect(() =>
      decryptBackupBuffer(
        encrypted,
        parseBackupEncryptionKey('fedcba9876543210'.repeat(4))!
      )
    ).toThrow(/No se pudo descifrar/);
  });

  it('rejects incomplete encrypted backups', () => {
    const incomplete = Buffer.from('CATASTRAVE-BACKUP-ENC1\n', 'ascii');
    expect(() => decryptBackupBuffer(incomplete, key)).toThrow(/incompleto/);
  });
});

import { describe, expect, it } from 'vitest';
import type { BackupDatabase } from '../../scripts/backup-common';
import {
  checkReferentialIntegrity,
  compareAssetPaths,
  compareDatabaseCounts,
} from '../../scripts/verify-restore';

const database = {
  version: 1,
  tenants: [{ id: 'tenant-1' }],
  users: [{ id: 'user-1' }],
  properties: [{ id: 'property-1', tenantId: 'tenant-1' }],
  propertyReviews: [{
    id: 'review-1', tenantId: 'tenant-1', propertyId: 'property-1', reviewerId: 'user-1',
  }],
} as unknown as BackupDatabase;

describe('verify restore checks', () => {
  it('passes when destination record counts match and fails with per-table details otherwise', () => {
    expect(compareDatabaseCounts(database, { tenants: 1, users: 1, properties: 1, propertyReviews: 1 }).matches).toBe(true);
    const result = compareDatabaseCounts(database, {
      tenants: 1,
      users: 0,
      properties: 1,
      propertyReviews: 1,
    });
    expect(result.matches).toBe(false);
    expect(result.detail).toContain('users: backup=1, destino=0');
  });

  it('checks review foreign keys against the backup database', () => {
    expect(checkReferentialIntegrity(database)).toEqual([]);
    const broken = {
      ...database,
      propertyReviews: [{ ...database.propertyReviews[0], propertyId: 'missing-property' }],
    } as BackupDatabase;
    expect(checkReferentialIntegrity(broken)).toEqual([
      'propertyReview review-1: propertyId missing-property no existe en properties',
    ]);
  });

  it('fails on missing manifest assets and reports extra destination objects separately', () => {
    const result = compareAssetPaths(
      ['media/photo.jpg', 'vault/contract.pdf'],
      ['media/photo.jpg', 'media/orphan.jpg'],
    );
    expect(result.missing).toEqual(['vault/contract.pdf']);
    expect(result.extra).toEqual(['media/orphan.jpg']);
  });

  it('treats legacy backups without propertyReviews as zero and detects a non-zero destination', () => {
    const legacy = { ...database, propertyReviews: [] };
    expect(compareDatabaseCounts(legacy, { tenants: 1, users: 1, properties: 1, propertyReviews: 0 }).matches).toBe(true);
    const mismatch = compareDatabaseCounts(legacy, { tenants: 1, users: 1, properties: 1, propertyReviews: 1 });
    expect(mismatch.matches).toBe(false);
    expect(mismatch.detail).toContain('propertyReviews: backup=0, destino=1');
  });
});

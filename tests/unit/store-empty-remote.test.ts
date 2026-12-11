import { describe, expect, it } from 'vitest';
import { shouldPreserveLocalForEmptyRemote } from '../../server/store';

describe('empty remote state protection', () => {
  const emptyRemote = { tenants: [], users: [], properties: [] };
  const tenant = {
    id: 'tenant-other',
    slug: 'other',
    brandConfig: {
      brandName: 'Other',
      tagline: 'Other',
      autoApproveAdvisors: false,
    },
    active: true,
    createdAt: '2026-12-10T00:00:00.000Z',
  };

  it('preserves a populated local mirror by default', () => {
    expect(
      shouldPreserveLocalForEmptyRemote(
        {
          tenants: [tenant],
          users: [],
          properties: [],
        },
        emptyRemote,
        false
      )
    ).toBe(true);
  });

  it('allows an explicit empty remote replacement', () => {
    expect(
      shouldPreserveLocalForEmptyRemote(
        {
          tenants: [tenant],
          users: [],
          properties: [],
        },
        emptyRemote,
        true
      )
    ).toBe(false);
  });

  it('allows an empty local and remote state', () => {
    expect(
      shouldPreserveLocalForEmptyRemote(
        { tenants: [], users: [], properties: [] },
        emptyRemote,
        false
      )
    ).toBe(false);
  });
});

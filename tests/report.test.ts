import { describe, expect, it } from 'vitest';
import { assess, type Attempt, type Variant } from '../src/report.ts';

function attempt(path: Attempt['path'], status: Attempt['status']): Attempt {
  return { path, status, detail: 'Hasil uji', durationMs: 100 };
}

function variant(backup: Attempt['status'] = 'restored'): Variant {
  return {
    backupAuth: backup === 'restored' ? 'local' : 'sso',
    healthy: [attempt('primary', 'restored'), attempt('backup', 'restored')],
    outage: [attempt('primary', 'blocked'), attempt('backup', backup)],
  };
}

describe('keputusan pemeriksaan pemulihan', () => {
  it('lulus saat jalur cadangan kandidat masih berfungsi', () => {
    expect(assess(variant(), variant(), 1).verdict).toBe('pass');
  });

  it('mendeteksi jalur terakhir yang hilang di kandidat', () => {
    expect(assess(variant(), variant('blocked'), 1).verdict).toBe('regression');
  });

  it('menandai baseline yang sudah gagal sebagai hasil belum meyakinkan', () => {
    expect(assess(variant('blocked'), variant('blocked'), 1).verdict).toBe('inconclusive');
  });

  it('menandai kegagalan uji kontrol kandidat sebagai hasil belum meyakinkan', () => {
    const candidate = variant('blocked');
    candidate.healthy[0] = attempt('primary', 'error');
    expect(assess(variant(), candidate, 1).verdict).toBe('inconclusive');
  });

  it('menandai kegagalan browser di tengah uji gangguan sebagai hasil belum meyakinkan', () => {
    expect(assess(variant(), variant('error'), 1).verdict).toBe('inconclusive');
  });

  it('membutuhkan bukti bahwa jalur utama benar-benar terhenti saat SSO mati', () => {
    const candidate = variant();
    candidate.outage[0] = attempt('primary', 'restored');
    expect(assess(variant(), candidate, 1).verdict).toBe('inconclusive');
  });
});

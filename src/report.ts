import { z } from 'zod';

export const paths = ['primary', 'backup'] as const;
export type RecoveryPath = (typeof paths)[number];

const attemptSchema = z.object({
  path: z.enum(paths),
  status: z.enum(['restored', 'blocked', 'error']),
  detail: z.string(),
  durationMs: z.number().int().nonnegative(),
});

const variantSchema = z.object({
  backupAuth: z.enum(['local', 'sso']),
  healthy: z.tuple([attemptSchema, attemptSchema]),
  outage: z.tuple([attemptSchema, attemptSchema]),
});

export const reportSchema = z.object({
  schemaVersion: z.literal(1),
  generatedAt: z.iso.datetime(),
  scenario: z.string(),
  minSurvivingPaths: z.literal(1),
  verdict: z.enum(['pass', 'regression', 'inconclusive']),
  summary: z.string(),
  baseline: variantSchema,
  candidate: variantSchema,
});

export type Attempt = z.infer<typeof attemptSchema>;
export type Attempts = [Attempt, Attempt];
export type Variant = z.infer<typeof variantSchema>;
export type Report = z.infer<typeof reportSchema>;

export function assess(
  baseline: Variant,
  candidate: Variant,
  minimum: number,
): Pick<Report, 'verdict' | 'summary'> {
  for (const [name, variant] of [
    ['baseline', baseline],
    ['kandidat', candidate],
  ] as const) {
    if (variant.healthy.some(({ status }) => status !== 'restored')) {
      return {
        verdict: 'inconclusive',
        summary: `Uji kontrol ${name} gagal saat SSO aktif. Periksa rincian pengujian.`,
      };
    }

    if (variant.outage[0].status !== 'blocked' || variant.outage.some(({ status }) => status === 'error')) {
      return {
        verdict: 'inconclusive',
        summary: `Bukti gangguan untuk ${name} belum lengkap. Periksa rincian pengujian.`,
      };
    }
  }

  const before = baseline.outage.filter(({ status }) => status === 'restored').length;
  const after = candidate.outage.filter(({ status }) => status === 'restored').length;

  if (before < minimum) {
    return {
      verdict: 'inconclusive',
      summary: 'Baseline sudah kehilangan seluruh jalur pemulihan saat SSO mati.',
    };
  }

  if (after < minimum) {
    return {
      verdict: 'regression',
      summary: 'Kandidat kehilangan jalur cadangan. Kedua jalur terhenti saat SSO utama mati.',
    };
  }

  return {
    verdict: 'pass',
    summary: 'Kandidat masih memiliki jalur pemulihan yang berhasil saat SSO utama mati.',
  };
}

import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runLab } from './lab.ts';
import { loadAccess, loadScenario } from './model.ts';
import { assess, type Report } from './report.ts';

async function main() {
  const { values } = parseArgs({
    options: {
      demo: { type: 'boolean' },
      baseline: { type: 'string' },
      candidate: { type: 'string' },
      report: { type: 'string', default: 'artifacts/ujipulih-report.json' },
    },
  });

  const baselineFile = values.baseline ?? 'lab/access.yml';
  const candidateFile = values.candidate ?? (values.demo ? 'examples/shared-login.yml' : 'lab/access.yml');
  const [baseline, candidate, scenario] = await Promise.all([
    loadAccess(baselineFile),
    loadAccess(candidateFile),
    loadScenario('scenarios/sso-outage.yml'),
  ]);

  const variants = await runLab(baseline, candidate);
  const decision = assess(variants.baseline, variants.candidate, scenario.minSurvivingPaths);
  const report: Report = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    scenario: scenario.title,
    minSurvivingPaths: scenario.minSurvivingPaths,
    ...decision,
    ...variants,
  };
  const output = resolve(values.report);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + '\n');

  const rows = [['Baseline', report.baseline], ['Kandidat', report.candidate]] as const;
  console.table(rows.map(([version, { healthy, outage }]) => ({
    versi: version,
    'utama normal': healthy[0].status,
    'cadangan normal': healthy[1].status,
    'utama saat SSO mati': outage[0].status,
    'cadangan saat SSO mati': outage[1].status,
  })));
  console.log(report.summary);
  console.log(`Laporan tersimpan di ${output}`);

  if (report.verdict === 'inconclusive') return 2;
  return (report.verdict === 'regression') === Boolean(values.demo) ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
}

import { readFile } from 'node:fs/promises';
import { parse } from 'yaml';
import { z } from 'zod';

const accessSchema = z.strictObject({
  backupAuth: z.enum(['local', 'sso']),
});

const scenarioSchema = z.strictObject({
  id: z.literal('sso-outage'),
  title: z.string().min(1),
  minSurvivingPaths: z.literal(1),
});

export type Access = z.infer<typeof accessSchema>;
export type Scenario = z.infer<typeof scenarioSchema>;

export async function loadAccess(file: string): Promise<Access> {
  return accessSchema.parse(parse(await readFile(file, 'utf8')));
}

export async function loadScenario(file: string): Promise<Scenario> {
  return scenarioSchema.parse(parse(await readFile(file, 'utf8')));
}

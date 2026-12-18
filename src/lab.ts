import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium, type Browser } from 'playwright';
import { issuer, localUser, origin, ssoUser, startFixture } from './fixture.ts';
import type { Access } from './model.ts';
import type { Attempt, Attempts, RecoveryPath, Variant } from './report.ts';

function compose(project: string, ...args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const process = spawn('docker', ['compose', '--project-name', project, ...args], { stdio: 'inherit' });
    process.once('error', reject);
    process.once('close', (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(`Docker Compose ${args.join(' ')} gagal (${code ?? signal}).`));
    });
  });
}

async function waitForSso() {
  const deadline = Date.now() + 120_000;
  const discovery = `${issuer.href}/.well-known/openid-configuration`;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(discovery, { signal: AbortSignal.timeout(2000) });
      if (response.ok && (await response.json()).issuer === issuer.href) return;
    } catch {
      // Keycloak can take several seconds to import its realm.
    }
    await sleep(1000);
  }
  throw new Error('Realm Keycloak belum siap setelah 120 detik.');
}

async function assertSsoStopped() {
  const reachable = await fetch(`${issuer.href}/.well-known/openid-configuration`, {
    signal: AbortSignal.timeout(4000),
  }).then(() => true, () => false);
  if (reachable) throw new Error('Endpoint SSO masih merespons setelah skenario penghentian.');
}

async function attempt(browser: Browser, access: Access, path: RecoveryPath): Promise<Attempt> {
  const startedAt = performance.now();
  const result = (status: Attempt['status'], detail: string): Attempt => ({
    path, status, detail, durationMs: Math.round(performance.now() - startedAt),
  });

  // Each path starts with a new checkout process and an empty browser session.
  const fixture = await startFixture(access);
  try {
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      page.setDefaultTimeout(8000);
      const checkoutUrl = `${origin}/checkout`;
      if ((await context.request.post(checkoutUrl)).status() !== 503) {
        return result('error', 'Checkout seharusnya gagal sebelum tindakan pemulihan.');
      }

      const response = await page.goto(`${origin}/ops/${path}`);
      if (response?.status() === 503 && await page.getByTestId('sso-unavailable').isVisible()) {
        return result('blocked', 'Login tidak tersedia karena jalur ini membutuhkan SSO utama.');
      }

      if (path === 'primary' || access.backupAuth === 'sso') {
        await page.locator('#username').fill(ssoUser.username);
        await page.locator('#password').fill(ssoUser.password);
        await page.locator('#kc-login').click();
      } else {
        await page.getByLabel('Pengguna').fill(localUser.username);
        await page.getByLabel('Kata sandi').fill(localUser.password);
        await page.getByRole('button', { name: 'Masuk cadangan' }).click();
      }

      await page.getByRole('button', { name: 'Pulihkan checkout' }).click();
      await page.getByTestId('recovery-result').waitFor();
      const checkout = await context.request.post(checkoutUrl);
      if (checkout.status() !== 201 || (await checkout.json()).status !== 'accepted') {
        return result('error', 'Jalur berhasil dibuka, tetapi checkout gagal menerima pesanan uji.');
      }
      return result('restored', 'Checkout menerima pesanan uji dari sesi baru.');
    } finally {
      await context.close();
    }
  } catch (error) {
    const message = error instanceof Error ? error.message.split('\n')[0] : String(error);
    return result('error', message);
  } finally {
    await fixture.close();
  }
}

async function runVariant(browser: Browser, access: Access): Promise<Attempts> {
  return [await attempt(browser, access, 'primary'), await attempt(browser, access, 'backup')];
}

export async function runLab(
  baseline: Access,
  candidate: Access,
): Promise<{ baseline: Variant; candidate: Variant }> {
  const project = `ujipulih-${randomBytes(5).toString('hex')}`;
  await compose(project, 'version');
  try {
    await compose(project, 'up', '-d', 'sso');
    await waitForSso();

    const browser = await chromium.launch({ executablePath: process.env.UJIPULIH_CHROMIUM });
    try {
      console.log('Uji kontrol saat SSO aktif');
      const beforeHealthy = await runVariant(browser, baseline);
      const afterHealthy = await runVariant(browser, candidate);

      console.log('Uji pemulihan saat SSO mati');
      await compose(project, 'stop', 'sso');
      await assertSsoStopped();

      return {
        baseline: {
          backupAuth: baseline.backupAuth,
          healthy: beforeHealthy,
          outage: await runVariant(browser, baseline),
        },
        candidate: {
          backupAuth: candidate.backupAuth,
          healthy: afterHealthy,
          outage: await runVariant(browser, candidate),
        },
      };
    } finally {
      await browser.close();
    }
  } finally {
    await compose(project, 'down', '--volumes', '--remove-orphans');
  }
}

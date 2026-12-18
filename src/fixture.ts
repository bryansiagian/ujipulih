import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import * as oidc from 'openid-client';
import type { Access } from './model.ts';
import type { RecoveryPath } from './report.ts';

export const checkoutPort = 3080;
export const ssoPort = 3081;
export const origin = `http://127.0.0.1:${checkoutPort}`;
export const issuer = new URL(`http://127.0.0.1:${ssoPort}/realms/ujipulih`);
const clientId = 'ujipulih-lab';
const redirectUri = `${origin}/oidc/callback`;

// These credentials belong to the disposable lab described in lab/realm.json.
export const ssoUser = { username: 'operator', password: 'operator-lab-only' };
export const localUser = { username: 'cadangan', password: 'cadangan-lab-only' };

type OidcLogin = {
  configuration: oidc.Configuration;
  path: RecoveryPath;
  verifier: string;
  nonce: string;
};

function page(response: ServerResponse, status: number, body: string) {
  response.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  response.end(`<!doctype html><html lang="id"><meta charset="utf-8">
  <title>Lab UjiPulih</title><main>${body}</main></html>`);
}

function json(response: ServerResponse, status: number, body: Record<string, string>) {
  response.writeHead(status, {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  });
  response.end(JSON.stringify(body));
}

function redirect(response: ServerResponse, location: string) {
  response.writeHead(303, { Location: location, 'Cache-Control': 'no-store' });
  response.end();
}

function cookie(request: IncomingMessage, name: string) {
  return request.headers.cookie?.split(/;\s*/).find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

export async function startFixture(access: Access) {
  let checkoutReady = false;
  const logins = new Map<string, OidcLogin>();
  const sessions = new Map<string, RecoveryPath>();

  function openSession(response: ServerResponse, path: RecoveryPath) {
    const token = randomUUID();
    sessions.set(token, path);
    response.setHeader('Set-Cookie', `uji_session=${token}; Path=/; HttpOnly; SameSite=Lax`);
    redirect(response, `/ops/${path}`);
  }

  async function beginOidc(response: ServerResponse, path: RecoveryPath) {
    let configuration: oidc.Configuration;
    try {
      configuration = await oidc.discovery(issuer, clientId, undefined, undefined, {
        execute: [oidc.allowInsecureRequests],
        timeout: 4,
      });
    } catch {
      page(response, 503, '<h1 data-testid="sso-unavailable">SSO utama tidak tersedia</h1>');
      return;
    }

    const state = oidc.randomState();
    const verifier = oidc.randomPKCECodeVerifier();
    const nonce = oidc.randomNonce();
    logins.set(state, { configuration, path, verifier, nonce });
    response.setHeader('Set-Cookie', `uji_oidc=${state}; Path=/oidc/callback; HttpOnly; SameSite=Lax`);

    const destination = oidc.buildAuthorizationUrl(configuration, {
      redirect_uri: redirectUri,
      scope: 'openid',
      state,
      nonce,
      code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
      code_challenge_method: 'S256',
    });
    redirect(response, destination.href);
  }

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? '/', origin);
    const { pathname } = url;
    const method = request.method;

    if (method === 'POST' && pathname === '/checkout') {
      json(response, checkoutReady ? 201 : 503, {
        status: checkoutReady ? 'accepted' : 'unavailable',
      });
      return;
    }

    if (method === 'GET' && pathname === '/oidc/callback') {
      const state = cookie(request, 'uji_oidc');
      const login = state ? logins.get(state) : undefined;
      if (!login || !state) {
        page(response, 400, '<h1>Sesi login lab tidak valid</h1>');
        return;
      }

      logins.delete(state);
      try {
        await oidc.authorizationCodeGrant(login.configuration, url, {
          pkceCodeVerifier: login.verifier,
          expectedState: state,
          expectedNonce: login.nonce,
        });
      } catch {
        page(response, 502, '<h1>SSO gagal mengonfirmasi sesi operator</h1>');
        return;
      }
      openSession(response, login.path);
      return;
    }

    const match = /^\/ops\/(primary|backup)(?:\/(login|restore))?$/.exec(pathname);
    if (!match) {
      page(response, 404, '<h1>Halaman lab tidak ditemukan</h1>');
      return;
    }

    const path = match[1] as RecoveryPath;
    const action = match[2];
    const authenticated = sessions.get(cookie(request, 'uji_session') ?? '') === path;
    const usesSso = path === 'primary' || access.backupAuth === 'sso';

    if (method === 'GET' && !action) {
      if (authenticated) {
        page(response, 200, `<h1>Pemulihan checkout</h1>
          <form method="post" action="/ops/${path}/restore"><button>Pulihkan checkout</button></form>`);
        return;
      }
      if (usesSso) {
        await beginOidc(response, path);
        return;
      }
      page(response, 200, '<h1>Akses cadangan lab</h1><form method="post" action="/ops/backup/login">' +
        '<label>Pengguna <input name="username" required></label>' +
        '<label>Kata sandi <input name="password" type="password" required></label>' +
        '<button>Masuk cadangan</button></form>');
      return;
    }

    if (method === 'POST' && request.headers.origin === origin) {
      if (action === 'login' && !usesSso) {
        let body = '';
        for await (const chunk of request) {
          body += chunk.toString();
          if (body.length > 4096) {
            page(response, 413, '<h1>Formulir terlalu besar</h1>');
            return;
          }
        }
        const form = new URLSearchParams(body);
        if (form.get('username') === localUser.username && form.get('password') === localUser.password) {
          openSession(response, path);
          return;
        }
      }
      if (action === 'restore' && authenticated) {
        checkoutReady = true;
        page(response, 200, '<h1 data-testid="recovery-result">Checkout dipulihkan</h1>');
        return;
      }
    }

    page(response, 403, '<h1>Akses lab ditolak</h1>');
  }

  const server = createServer((request, response) => {
    void handle(request, response).catch(() => {
      if (response.headersSent) {
        response.destroy();
      } else {
        page(response, 500, '<h1>Aplikasi uji mengalami kesalahan</h1>');
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(checkoutPort, '127.0.0.1', () => {
      server.off('error', reject);
      resolve();
    });
  });

  return {
    close: () => new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
      server.closeAllConnections();
    }),
  };
}

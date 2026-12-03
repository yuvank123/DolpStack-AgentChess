import fs from 'fs';
import path from 'path';

export interface GraphConfig {
  tenantId: string; clientId: string; clientSecret: string;
  driveId: string; userId: string; folder: string;
}

export const graphConfigured = (g: GraphConfig) =>
  !!(g.tenantId && g.clientId && g.clientSecret && (g.driveId || g.userId));

const CHUNK = 320 * 1024 * 10; // Graph requires multiples of 320 KiB

async function getToken(g: GraphConfig): Promise<string> {
  const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(g.tenantId)}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: g.clientId, client_secret: g.clientSecret,
      scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials',
    }),
  });
  if (!res.ok) throw new Error(`Graph token request failed: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { access_token: string }).access_token;
}

/** Uploads (replacing any existing file of the same name) to OneDrive/SharePoint via Microsoft Graph. */
export async function uploadFiles(g: GraphConfig, files: string[]): Promise<string[]> {
  const token = await getToken(g);
  const base = g.driveId
    ? `https://graph.microsoft.com/v1.0/drives/${encodeURIComponent(g.driveId)}`
    : `https://graph.microsoft.com/v1.0/users/${encodeURIComponent(g.userId)}/drive`;
  const folder = g.folder.split('/').filter(Boolean).map(encodeURIComponent).join('/');
  const urls: string[] = [];

  for (const file of files) {
    const name = path.basename(file);
    const session = await fetch(`${base}/root:/${folder}/${encodeURIComponent(name)}:/createUploadSession`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } }),
    });
    if (!session.ok) throw new Error(`Graph createUploadSession(${name}) failed: ${session.status} ${await session.text()}`);
    const { uploadUrl } = (await session.json()) as { uploadUrl: string };

    const size = fs.statSync(file).size;
    const fd = fs.openSync(file, 'r');
    try {
      let last: Response | undefined;
      for (let start = 0; start < Math.max(size, 1); start += CHUNK) {
        const len = Math.min(CHUNK, size - start);
        const buf = Buffer.alloc(len);
        fs.readSync(fd, buf, 0, len, start);
        last = await fetch(uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Length': String(len), 'Content-Range': `bytes ${start}-${start + len - 1}/${size}` },
          body: buf,
        });
        if (!last.ok) throw new Error(`Graph upload chunk of ${name} failed: ${last.status} ${await last.text()}`);
      }
      const item = last ? ((await last.json().catch(() => ({}))) as { webUrl?: string }) : {};
      urls.push(item.webUrl ?? name);
    } finally {
      fs.closeSync(fd);
    }
  }
  return urls;
}

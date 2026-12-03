import 'dotenv/config';

const num = (v: string | undefined, d: number) => {
  const n = Number(v);
  return v !== undefined && v !== '' && Number.isFinite(n) ? n : d;
};

export const config = {
  port: num(process.env.PORT, 3037),
  databaseUrl: process.env.DATABASE_URL ?? 'postgres://chess:chess@localhost:5432/chess',
  databaseSsl: process.env.DATABASE_SSL === 'true',
  exportDir: process.env.EXPORT_DIR ?? './exports',
  exportEveryMinutes: num(process.env.EXPORT_EVERY_MINUTES, 0),
  google: {
    // Path to the service-account key file, OR the JSON itself (handy on hosts with env-only secrets)
    serviceAccount: process.env.GOOGLE_SERVICE_ACCOUNT_JSON ?? '',
    sheetId: process.env.GOOGLE_SHEET_ID ?? '',
  },
  graph: {
    tenantId: process.env.MS_TENANT_ID ?? '',
    clientId: process.env.MS_CLIENT_ID ?? '',
    clientSecret: process.env.MS_CLIENT_SECRET ?? '',
    driveId: process.env.MS_DRIVE_ID ?? '',
    userId: process.env.MS_USER_ID ?? '',
    folder: process.env.MS_UPLOAD_FOLDER ?? 'DolpBrain/chess-data',
  },
};

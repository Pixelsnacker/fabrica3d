/**
 * Leichtgewichtige Google-Drive-Anbindung für das Recall-Backup.
 *
 * Es wird ausschließlich der "appDataFolder"-Scope verwendet – ein versteckter,
 * app-eigener Ordner. Die App sieht keine anderen Dateien des Nutzers, und es
 * werden keine Server-Secrets benötigt: Der OAuth-Flow läuft komplett im Browser
 * über Google Identity Services (GIS).
 *
 * Aktivierung: VITE_GOOGLE_CLIENT_ID setzen (OAuth-Client-ID, Typ "Web").
 */

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCOPE = "https://www.googleapis.com/auth/drive.appdata";
const BACKUP_FILENAME = "fabrica-recall-backup.json";
const GIS_SRC = "https://accounts.google.com/gsi/client";

export function isDriveConfigured(): boolean {
  return Boolean(CLIENT_ID && CLIENT_ID.trim().length > 0);
}

// --- GIS-Skript einmalig laden -------------------------------------------------
let gisPromise: Promise<void> | null = null;
function loadGis(): Promise<void> {
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((resolve, reject) => {
    if (typeof window === "undefined") return reject(new Error("Kein Browser-Kontext."));
    if ((window as any).google?.accounts?.oauth2) return resolve();
    const script = document.createElement("script");
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Google-Anmeldedienst konnte nicht geladen werden."));
    document.head.appendChild(script);
  });
  return gisPromise;
}

// --- Access-Token besorgen -----------------------------------------------------
let cachedToken: { token: string; expiresAt: number } | null = null;

async function getAccessToken(): Promise<string> {
  if (!isDriveConfigured()) {
    throw new Error("Google Drive ist nicht konfiguriert (VITE_GOOGLE_CLIENT_ID fehlt).");
  }
  if (cachedToken && cachedToken.expiresAt > Date.now() + 60_000) {
    return cachedToken.token;
  }
  await loadGis();

  return new Promise<string>((resolve, reject) => {
    try {
      const tokenClient = (window as any).google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID,
        scope: SCOPE,
        callback: (resp: { access_token?: string; expires_in?: number; error?: string }) => {
          if (resp.error || !resp.access_token) {
            reject(new Error(resp.error || "Zugriff verweigert."));
            return;
          }
          cachedToken = {
            token: resp.access_token,
            expiresAt: Date.now() + (resp.expires_in ?? 3600) * 1000,
          };
          resolve(resp.access_token);
        },
      });
      tokenClient.requestAccessToken({ prompt: "" });
    } catch (e) {
      reject(e instanceof Error ? e : new Error("Token-Anforderung fehlgeschlagen."));
    }
  });
}

async function findBackupFileId(token: string): Promise<string | null> {
  const url = new URL("https://www.googleapis.com/drive/v3/files");
  url.searchParams.set("spaces", "appDataFolder");
  url.searchParams.set("q", `name = '${BACKUP_FILENAME}'`);
  url.searchParams.set("fields", "files(id,name,modifiedTime)");
  const res = await fetch(url.toString(), {
    headers: { authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Drive-Abfrage fehlgeschlagen.");
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

/** Speichert (bzw. überschreibt) das Backup im app-eigenen Drive-Ordner. */
export async function saveBackupToDrive(jsonContent: string): Promise<void> {
  const token = await getAccessToken();
  const existingId = await findBackupFileId(token);

  const boundary = "-------recall" + Math.random().toString(16).slice(2);
  const metadata: Record<string, unknown> = { name: BACKUP_FILENAME, mimeType: "application/json" };
  if (!existingId) metadata.parents = ["appDataFolder"];

  const body =
    `--${boundary}\r\n` +
    "Content-Type: application/json; charset=UTF-8\r\n\r\n" +
    JSON.stringify(metadata) +
    `\r\n--${boundary}\r\n` +
    "Content-Type: application/json\r\n\r\n" +
    jsonContent +
    `\r\n--${boundary}--`;

  const method = existingId ? "PATCH" : "POST";
  const endpoint = existingId
    ? `https://www.googleapis.com/upload/drive/v3/files/${existingId}?uploadType=multipart`
    : "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart";

  const res = await fetch(endpoint, {
    method,
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": `multipart/related; boundary=${boundary}`,
    },
    body,
  });
  if (!res.ok) throw new Error("Hochladen zu Google Drive fehlgeschlagen.");
}

/** Lädt das Backup aus dem app-eigenen Drive-Ordner (oder null, wenn keins existiert). */
export async function loadBackupFromDrive(): Promise<string | null> {
  const token = await getAccessToken();
  const id = await findBackupFileId(token);
  if (!id) return null;
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${id}?alt=media`,
    { headers: { authorization: `Bearer ${token}` } }
  );
  if (!res.ok) throw new Error("Herunterladen von Google Drive fehlgeschlagen.");
  return res.text();
}

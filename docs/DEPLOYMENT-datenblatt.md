# Produktdatenblatt-Konfigurator – Architektur & Deployment

## Backend = gemeinsame Lovable-Supabase
Der Konfigurator nutzt **dieselbe Supabase-Datenbank wie die Lovable-App**
(Projekt `couqdypfudqvqtmwfupo`). Dadurch teilen sich fabrica3d und Lovable
denselben Datenbestand – Änderungen sind über den Permanentlink überall
synchron (Webseite **und** ERP/Lotus Notes).

- Tabellen: `datasheets`, `datasheet_translations` (DE/EN/PL/FR), `companies`,
  `plants`, `product_groups`, `app_settings`
- Storage-Bucket: `product-images`
- Edge Function `translate-datasheet` (KI-Übersetzung DE→EN/PL/FR) wird beim
  Speichern automatisch aufgerufen
- Zugangsdaten stehen in `client/src/pages/datenblatt/supabase.ts`
  (öffentlicher anon-Key, RLS-geschützt) und sind per Env überschreibbar:
  `VITE_DATASHEET_SUPABASE_URL`, `VITE_DATASHEET_SUPABASE_ANON_KEY`

> Es ist **keine eigene DB-Migration nötig** – das Schema existiert bereits in
> der Lovable-Supabase. Der Browser/Client spricht direkt mit Supabase.

## Routen
- `/datenblatt` – Übersicht (Liste, Suche, Status-Tabs)
- `/datenblatt/:id` – Editor (Live-A4-Vorschau, Sprachen, PDF, Status-Workflow)
- `/datenblatt/p/:slug` – öffentlicher Permanentlink (einbettbar; `?embed=1`,
  `?pdf=1`, `?lang=en|pl|fr`)

## Deployment der fabrica3d-Seite (für die /datenblatt-UI)
Die volle App (Express + tRPC + Vite-Client) wird über `Dockerfile.app`
deployt (separater Railway-Service, lässt die Kilometer-PWA unberührt):

1. Railway → New Service → Repo `Pixelsnacker/fabrica3d`
2. Build → Dockerfile-Pfad = `Dockerfile.app`
3. Variablen: `JWT_SECRET` (für übrige Features), optional MySQL `DATABASE_URL`
   (für Kalkulator/Bilder – **nicht** für Datenblätter nötig)
4. Deploy → `https://<service>.up.railway.app/datenblatt`

## Schnelle Optik-Vorschau (ohne Server)
`docs/datenblatt-preview.html` im Browser öffnen.

## Testen
Da Supabase im Build-Sandbox geblockt ist, erfolgt der Funktionstest im
Browser/Produktion (dort ist Supabase erreichbar). `pnpm check` und
`pnpm build` laufen grün.

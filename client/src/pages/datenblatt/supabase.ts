// Supabase-Client für den Produktdatenblatt-Konfigurator.
// Zeigt auf die bestehende Lovable-Cloud-Datenbank (Projekt couqdypfudqvqtmwfupo),
// damit fabrica3d und die Lovable-App dieselben Daten teilen ("Datenbank muss sein").
// URL + öffentlicher anon-Key sind nicht geheim (RLS regelt Zugriff) und können
// per Env (VITE_DATASHEET_SUPABASE_URL / _ANON_KEY) überschrieben werden.
import { createClient } from "@supabase/supabase-js";

const URL =
  (import.meta.env.VITE_DATASHEET_SUPABASE_URL as string | undefined) ??
  "https://couqdypfudqvqtmwfupo.supabase.co";

const ANON_KEY =
  (import.meta.env.VITE_DATASHEET_SUPABASE_ANON_KEY as string | undefined) ??
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImNvdXFkeXBmdWRxdnF0bXdmdXBvIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzcyOTE4NTYsImV4cCI6MjA5Mjg2Nzg1Nn0.Dgf-N4PXnEeVWaiFxX7rJFMycS2HiW2mTpOyx4WEYIE";

export const dsSupabase = createClient(URL, ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

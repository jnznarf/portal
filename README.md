# GCF

Startseite für eigene Web-Apps mit Zwei-Faktor-Anmeldung. Jede App bleibt eigenständig
und behält ihre eigene Anmeldung; das Portal verlinkt nur.

- Oberfläche: statische Dateien über GitHub Pages
- Anmeldung und App-Liste: eigenes Supabase-Projekt, Zugriff erst nach bestätigtem zweitem Faktor (`aal2`)
- Sitzung: endet beim Schließen des Fensters oder nach 30 Minuten ohne Eingabe
- `config.js` enthält nur öffentliche Werte. Keine geheimen Schlüssel in dieses Repository laden.
- Bei geänderter Dateiliste in `sw.js` die Versionsnummer erhöhen.

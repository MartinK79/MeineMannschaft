# Meine Mannschaft

Web-App für eine Jugendmannschaft: Spieler, Aufstellung, Live-Spiel mit Wechseln und Toren, Statistik.
Ohne Server und ohne fremde Bibliotheken. Alle Daten liegen im Browser des Geräts.

- Starten: `python3 -m http.server 5180 --bind 127.0.0.1`, dann http://localhost:5180 öffnen
- Tests: http://localhost:5180/tests/ öffnen
- Offline-Betrieb und Installation auf dem Handy brauchen eine HTTPS-Adresse
- Nach Änderungen an der App die Versionsnummer `CACHE` in `sw.js` erhöhen

`logic.js` enthält die Spiellogik, `app.js` die Oberfläche.

Veröffentlichen mit GitHub Pages: siehe `ANLEITUNG-HANDY.md`.

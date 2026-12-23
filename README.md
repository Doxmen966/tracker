# Tracker

Ein Tagebuch zum Antippen: Abends in zwei Minuten festhalten, wie der Tag war, und später sehen, was dir guttut. Läuft als Web-App in einem einzigen Container, alle Daten bleiben auf deinem Server.

<p>
  <img src="docs/heute.png" width="24%" alt="Eintrag für heute mit Stimmung, Gefühlen und Feldern">
  <img src="docs/ueberblick.png" width="24%" alt="Überblick mit Stimmung im Schnitt und auffälligen Zusammenhängen">
  <img src="docs/jahr.png" width="24%" alt="Jahreskalender, jeder Tag nach Stimmung eingefärbt">
  <img src="docs/ziele.png" width="24%" alt="Ziele mit Verlauf der letzten Tage und Wochen">
</p>

- **Eintragen:** Stimmung, Gefühle, eigene Felder und Notiz auf einer Seite. Alles wird sofort gespeichert, ohne Empfang wird es nachgeholt. Vergessene Tage lassen sich nachtragen.
- **Bereiche und Felder:** frei anlegen oder aus Vorlagen übernehmen. Ja/Nein, Auswahl, Mehrfachauswahl, Anzahl, Skala, Zahl, Uhrzeit, Dauer und Freitext, Einheiten frei wählbar.
- **Ziele:** pro Tag, Woche oder Monat, als Summe, Schnitt oder Anzahl Tage.
- **Auswertung:** Verläufe, Jahreskalender, Wochentage, Zusammenhänge am selben Tag und am Folgetag, Ziele, Rückblick auf Woche, Monat und Jahr. Filterbar, z. B. nur Arbeitstage.
- **Erinnerung:** täglich zur gewählten Uhrzeit, aber nur, wenn der Tag noch leer ist.
- **Export:** alles als CSV, passend für deutsches Excel.

## Auf Unraid installieren

1. Im Unraid-Terminal die Vorlage laden:

   ```sh
   wget -O /boot/config/plugins/dockerMan/templates-user/my-tracker.xml https://raw.githubusercontent.com/Doxmen966/tracker/main/unraid/tracker.xml
   ```

2. **Docker → Add Container**, bei *Template* **tracker** wählen und **Apply**.
3. `http://<IP deines Servers>:8585` öffnen und ein Passwort festlegen.

Alternativ kannst du das Passwort in der Vorlage als `APP_PASSWORD` setzen. Es hat dann immer Vorrang. Das hilft auch, wenn du es vergessen hast.

### HTTPS über Tailscale

Benachrichtigungen und das Installieren als App erlauben Browser nur über HTTPS. Ab Unraid 7 geht das direkt am Container:

1. In der Tailscale-Verwaltung unter **DNS** *MagicDNS* und *HTTPS Certificates* einschalten.
2. Den Container bearbeiten, **Use Tailscale** einschalten, als Hostname `tracker` eintragen und bei **Tailscale Serve** *Serve* wählen, nicht *Funnel*.
3. **Apply**, danach im Log des Containers dem Link zur Anmeldung folgen.

Die App ist dann in deinem Tailnet unter `https://tracker.<dein-tailnet>.ts.net` erreichbar. Mehr dazu in der [Anleitung von Unraid](https://docs.unraid.net/unraid-os/system-administration/secure-your-server/tailscale).

### Aufs Handy

- **Android:** die HTTPS-Adresse in Chrome öffnen, im Menü **App installieren**. Danach in der App die Erinnerung einschalten (auf der Startseite oder unter **Einstellungen**) und eine Testnachricht senden. Das gilt pro Browser und Gerät.
- **Brave** blockiert Nachrichten ab Werk. In den Brave-Einstellungen unter Datenschutz die Google-Dienste für Push-Nachrichten erlauben und Brave neu starten.
- **iPhone:** in Safari **Teilen → Zum Home-Bildschirm**, die App von dort öffnen und dann die Nachrichten einschalten.

Wer lieber die App [ntfy](https://ntfy.sh) nutzt, trägt in den Einstellungen ein Thema ein. Das geht auch ohne HTTPS.

### Updates

Jede Änderung auf `main` wird getestet und als neues Image nach `ghcr.io/doxmen966/tracker` gebaut. Unraid zeigt beim Container dann **apply update** an (oder über **Check for Updates**). Die Daten bleiben dabei erhalten.

### Sichern

Alles liegt in `/mnt/user/appdata/tracker`. Den Container vor dem Kopieren kurz stoppen, dann ist die Datenbank in sich vollständig.

## Umgebungsvariablen

| Variable | Standard | Bedeutung |
|---|---|---|
| `APP_PASSWORD` | leer | Festes Passwort. Leer: wird beim ersten Öffnen festgelegt. |
| `TZ` | von Unraid | Zeitzone für Erinnerung und Tageswechsel |
| `PUID` / `PGID` | `99` / `100` | Besitzer der Daten |
| `PORT` | `8080` | Port im Container |

## Entwickeln

Node 22.18 oder neuer.

```sh
npm install
npm run dev        # App auf http://localhost:5173, Server auf 8080
npm test
npm run typecheck
npm run build && npm run demo   # mit Beispieldaten, Passwort demo1234
```

`shared/` enthält alles, was Server und Oberfläche teilen (Typen, Ziele, Statistik), `server/` die API mit SQLite, `src/` die Oberfläche in React.

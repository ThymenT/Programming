# Neon Rails: overdracht voor een nieuwe chat

Stand: build **3.63.0** op branch `claude/subway-surfers-android-apk-zosngg` (GitHub: `ThymenT/Programming`). Pushen werkt sinds 16 dec. De branch begint met één schone commit (de stand van 3.62 zonder APK); de oude geschiedenis staat niet op GitHub.

**Koers voor de komende tijd: zie `PLAN.md`** (het grote plan voor 4.0 "Last Mile": verhaal, voortgang, opruimen, nieuwe look en renners, met fasering). Werk volgens de fases daarin; de open beslispunten staan in hoofdstuk 22; de besluiten tot nu toe bovenaan het plan.

## Eerst doen in een nieuwe chat

1. **Keystore terugzetten.** De gebruiker uploadt `neonrails-release.keystore` (2,6 KB). Zet hem op `neon-rails/android/neonrails-release.keystore`. Wachtwoord en alias zijn allebei `neonrails`; dat zijn de standaardwaarden in `build.sh`.
   - Zonder deze keystore maakt `build.sh` stilletjes een nieuwe aan. De APK kan dan niet als update over de geïnstalleerde app heen, en de gebruiker verliest zijn voortgang als hij de app verwijdert.
   - Commit de keystore nooit.
2. **Android-SDK installeren** (zit niet in een nieuwe container): draai `bash neon-rails/tools/setup-android-sdk.sh`. Duurt ongeveer 20 s en is getest. Het script installeert build-tools 36.0.0 en platform android-36 in `/opt/android-sdk`. Java 21 en node zitten al in de standaardomgeving.
3. **Node-modules installeren:** draai `cd neon-rails/web && npm install`. esbuild staat in `package.json`.
4. **Bouwen:** draai `cd neon-rails && ./build.sh` om te controleren dat alles bouwt.

## Werkafspraken

- **Taal:** antwoord de gebruiker altijd in het Nederlands.
- **Releaseroutine ("Als je iets commit, geef me dan een apk"):**
  1. Verhoog `BUILD` in `web/src/main.js`.
  2. Zet een nieuwe sectie `### New in X` bovenaan de lijst met versies in `README.md`.
  3. Draai `./build.sh` in `neon-rails/`. Dat maakt `dist/NeonRails.apk` en `build/assets/www`.
  4. Stage alles: `git add -A neon-rails`.
  5. Haal de keystore en de cache er weer uit: `git reset -q neon-rails/android/neonrails-release.keystore neon-rails/tools/sculpt/__pycache__`.
  6. Commit met de standaard trailers (Co-Authored-By / Claude-Session).
  7. Push: `git push -u origin <de branch van deze chat>` (16 dec: `claude/focused-hopper-v0g14k`). `dist/` staat in `.gitignore`; de APK gaat nooit mee, want GitHub weigert bestanden boven de 100 MB.
  8. Stuur de APK naar de gebruiker als bijlage.
  9. Draai de testreeks (zie hieronder).
- **Nooit committen:** `android/neonrails-release.keystore` en `tools/sculpt/__pycache__`.
- **Origineel blijven:** geen namen, personages, art of muziek uit Subway Surfers.
- **Modellen:** nooit vereenvoudigen als dat ten koste gaat van kwaliteit of uiterlijk.
- **`pip install` is geweigerd;** probeer het niet opnieuw. numpy, ffmpeg, PIL en playwright zijn er al.

## Architectuur (web/src, three.js r170 in een Android WebView)

| Bestand | Inhoud |
|---|---|
| `main.js` | Opstarten, `BUILD`, foutscherm (regel:kolom + stack) |
| `game.js` | Gameloop, speler, input, power-ups, Pulse (`pulseCheck`/`pulseJudge`/`endPulse`), `droneBounce`, intro (`introParcel`), parcel runs |
| `world.js` | Parcours-generator, `addObstacle`, `pulseRow`, **arriving obstacles** (`arrival()`/`landed()`), sync van meshes |
| `gimmicks.js` | Districtgimmicks: blast door, kraan, slap switch, **drone-keten** (5 drones, V-formatie-invlieg, banen en hoogtes, `o.padY`), wall-runs |
| `boss.js` | De Warden (interval: `nextAt` 2500–3500 / 2650–3650 / 5000–7000 × distK) |
| `city.js` | Districten, gebouwen, luifels, tunnels |
| `ui.js` | HUD, menu's, instellingen (`musicCheck()` onder SOUND), PULSE-tag (`.many`) |
| `index.html` | Alle CSS en HUD-markup (lefty-regels, `#tagBtn`, `#abilityBtn > svg`) |
| `audio.js` | Audio-klasse: bussen (`mus`/`sfx`), `schedule()` elke 25 ms, auto-resume (`onstatechange` → kick), **uitvalmeter** `meterTick()` |
| `tracks.js` | DJ-mixen van de opgenomen nummers per slot (mix/launch/slam/drop/stop/fade, hold/rescue/prime) |
| `streamel.js` | **SongStore + StreamEl**: MP3 frames parsen, stukken van 256 frames decoderen, AudioBufferSources ver vooruit inplannen, naadloze crossfades, vangnet met hele nummers en daarna `<audio>`. Zelfbijsturend `store.ahead` (1–2,5×, in localStorage `nr.musicAhead`) |
| `music.js` | Synth-fallback als er geen opgenomen muziek is |
| `assets/music/manifest.json` | bpm, beatgrid, cues, drops, loop-punten per nummer; opener `start: 0.085` |

## Muziek: stand van zaken

- **Doel van de gebruiker:** de muziek mag *nooit* wegvallen.
- **Gedaan:**
  - Streaming via StreamEl met 10 s ingepland en 22 s vooruit gedecodeerd.
  - Rescue/hold: een nieuw nummer neemt pas over als het echt speelt.
  - De audio herstart zichzelf na een onderbreking.
  - Stille dips in de opnames zijn met een beat-synchrone echo gevuld (opener rond 10,6 s; Rush Mode rond 61,5 s en 103 s). De timing is tot op de sample geverifieerd.
  - Een uitvalmeter in de game met zelfbijsturende buffer.
- **Getest:** alleen in headless desktop-Chromium (geen gaten bij 1× en 6× CPU-throttle). **Niet bevestigd op een echte telefoon.**
- **Open:** de gebruiker moet na een paar runs de regel *Instellingen → Sound → "Music check"* doorgeven. Vanaf 3.63 staat die regel er altijd, met het versienummer erachter. Hij toont het aantal uitvallen, de langste, het nummer en de seconde van de laatste, en de bufferstand.
  - Op een screenshot van 16 dec ontbrak de regel. Waarschijnlijk stond er toen nog een versie van vóór 3.60 op de telefoon.
  - Tweede screenshot (16 dec): *"Music check: no dropouts this session"*, zonder versienummer. Die tekst hoort bij 3.60–3.62, dus niet bij 3.63. Dat is één sessie zonder uitval op een echte telefoon: een goed teken, maar nog geen bewijs voor "nooit".
  - **Nog nodig:** meerdere sessies op 3.63 (regel eindigt op `version 3.63.0`), verspreid over een paar dagen. Staat er een cut-out, los dan precies dat nummer op die seconde op.

## Recente versies (details in README)

| Versie | Wat |
|---|---|
| 3.56 | Assetpass |
| 3.57 | MP3-streaming, snellere Pulse (beweging op elke beat, soms twee per beat), crashfix `introParcel` |
| 3.58 | Drones vliegen in formatie en stuiteren je over banen en hoogtes; obstakels die invliegen (drop/rise/slide); Warden 40% minder vaak; TAG IN-knop in linkshandige modus naar rechts |
| 3.59 | Echo in de stille dips van de opnames; HUD-fixes (PULSE-balk duwde de muntenteller weg, bliksem-icoon over "READY") |
| 3.60–3.61 | Uitvalmeter (telt pas na het eerste geluid van een nummer) |
| 3.62 | Buffer stuurt zichzelf bij na een uitval |
| 3.63 | "Music check" altijd zichtbaar, met versienummer |

## Testen (`tools/tests/`)

- **Dev-build zonder APK:** draai `tools/tests/dev.sh` (zet `OUT=/tmp/nr-www`). Serveer met `cd /tmp/nr-www && python3 -m http.server 8790`.
- **APK-bundel (na `./build.sh`):** serveer vanuit `build/assets/www`, apart op poort 8765 en op poort 8766. Draai beide servers vanuit die map.
- **Vaste testreeks:** `flow.js <outdir>` (8766), `routes.js`, `a11y.js` en `glitch5.js` (8765), `storytest.js` (8790, dev-build). De scripts verwachten nog de oude `out`-mappen naast zich; maak de map met `mkdir` voordat je een test start.
- **Overige tests:**

  | Script | Wat het test |
  |---|---|
  | `tgap.js new` | Gat-meting via een AudioWorklet (`THROTTLE=6` voor 6× trager CPU) |
  | `tmeter.js` | Uitvalmeter en zelfbijsturing |
  | `tpulse2.js` | Pulse-bot |
  | `stress.js` | Lange runs, foutjacht |
  | `tdr58.js` | Drone-keten |
  | `tgim.js` | Gimmicks |

- **Playwright/Chromium** is voorgeïnstalleerd (`require('playwright')`, swiftshader).
- **Audit van 3.62** (16 dec): 9,3 km door alle districten zonder JS-fouten.

## Ideeën en open punten

1. Wachten op de echte "Music check"-uitslag van de telefoon. Pak eventuele uitvallen gericht aan (nummer en seconde staan erbij).
2. Er zijn nog meer obstakels die je zou kunnen laten invliegen, bijvoorbeeld een stilstaande trein die door een kraan wordt neergezet. De gebruiker vond de container die invliegt erg leuk.
3. Drones vliegen nu in een V naar hun plek; een eigen geluid bij het invliegen kan nog.

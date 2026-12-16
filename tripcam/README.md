# TripCam — lokale Android-babyfoon voor de Arenti P2Q

Native Android-app (Kotlin, Jetpack Compose, Material 3, minSdk 26, targetSdk 35) die **rechtstreeks via wifi** met de camera praat: RTSP voor beeld en geluid, ONVIF voor PTZ. Geen cloud, geen thuisserver.

## Installeren op jullie telefoons

1. Zet `TripCam-1.0.3.apk` op de telefoon (bijvoorbeeld via Google Drive, WhatsApp-naar-jezelf of een USB-kabel).
2. Tik op het bestand. Android vraagt eenmalig om **"Installeren uit onbekende bronnen"** toe te staan voor die app (Bestanden / Chrome / Drive). Sta dat toe en installeer.
3. Open TripCam. De setup staat al ingevuld: `192.168.178.159`, RTSP `8554`, ONVIF `8000`, gebruiker `admin`, substream `Streaming/Channels/102`, hoofdstream `Streaming/Channels/101`. Vul alleen het **wachtwoord** in.
4. Tik op **Test verbinding**. Bij `RTSP-stream: OK ✓` tik je op **Opslaan en starten**.
5. Sta **meldingen** toe. Die zijn nodig voor VOX-meldingen en het verbindingsalarm bij een vergrendeld scherm.
6. **Tweede telefoon:**
   - Op telefoon 1: *Instellingen → Tweede telefoon koppelen → Toon QR-code*.
   - Op telefoon 2: installeer de app en kies *Koppel via QR-code van andere telefoon*.
   - Het koppelen gaat volledig offline.

**Tip:** zet TripCam bij *Instellingen → Apps → TripCam → Batterij* op **Onbeperkt**. Zo onderbreekt Android de bewaking 's nachts niet.

### Direct testen na installatie
Ga naar *Instellingen → Test- & debugpaneel*:
- **Simuleer stream-uitval:** na de ingestelde time-out (standaard 10 s) moet het alarm klinken, ook bij Stil/Niet storen.
- **Test VOX-trigger:** melding, zacht geluid en het scherm licht op.
- **Demo-modus:** een gesimuleerde babykamer om alles zonder camera te proberen.

## Versies
- **1.0.3:** experimentele schakelaar *praten via de gewone audiotrack*.
  - Uit de diagnose bleek dat de P2Q (server `pps_rtsp`) lokaal géén ONVIF-backchannel heeft: geen DeviceIO en geen AudioOutput, en de Require-header wordt genegeerd.
  - De tweerichtingsaudio van de Arenti-app loopt via hun eigen P2P-/cloudprotocol.
- **1.0.2:** terugspreken herkent meer camera's.
  - Naast `a=sendonly` worden nu ook geaccepteerd: een expliciete `a=sendrecv`-audiotrack, en een extra audiotrack die alleen verschijnt als om het backchannel gevraagd wordt.
  - Nieuw in het debugpaneel: *Terugspreek-diagnose*, met de ruwe RTSP- en ONVIF-antwoorden over audio, om te kopiëren of te delen.
- **1.0.1:** het streampad wordt automatisch gevonden.
  - De camera gaf `DESCRIBE 454` op het pad `/102`.
  - Nieuwe standaard: `Streaming/Channels/101|102`.
  - *Test verbinding* en de draaiende app vragen de juiste adressen op via ONVIF `GetStreamUri`. Lukt dat niet, dan proberen ze bekende paden. Het gevonden pad wordt opgeslagen.
- **1.0.0:** eerste versie.

## Functies
| Onderdeel | Waar |
|---|---|
| Live beeld via Media3 RTSP, SD (102) / HD (101), TCP/UDP, buffer 150–1000 ms | `service/MonitorEngine.kt` |
| RMS-dB-meting vóór het dempen (`AudioLevelProcessor`) | `media/AudioLevelProcessor.kt` |
| VOX: drempel, debounce, nalooptijd en losse schakelaars voor scherm, geluid, trillen, melding en auto-geluid | `monitor/VoxEngine.kt` |
| Fail-safe: heartbeats voor beeld en geluid, alarm N s na de laatste heartbeat via `USAGE_ALARM`, opnieuw verbinden met backoff van 1→2→4→8→15 s | `monitor/FailSafe.kt`, `service/AlertSounds.kt` |
| Foreground service (mediaPlayback) met de knoppen Dempen en Stoppen, plus wifi- en wake-lock | `service/BabyMonitorService.kt` |
| Nachtkastje-modus: OLED-zwart, grote klok, rood- of amberfilter, licht op bij VOX of een tik | `ui/NightstandOverlay.kt` |
| ONVIF PTZ (ContinuousMove/Stop/presets), WS-Security digest, correctie voor de klok van de camera | `onvif/` |
| Pinch-to-zoom tot 4×, dubbeltik om te resetten, beeld-in-beeld | `ui/VideoSurface.kt`, `MainActivity.kt` |
| Terugspreken: RTSP-backchannel met G.711 μ-law/A-law en echo-demping | `talk/` |
| Witte, roze en bruine ruis, regen, baarmoeder/hartslag en wiegeliedje, met slaaptimer en fade-out | `sound/` |
| Geluidstijdlijn (60 min / 8 uur), foto's en clips via MediaStore | `history/`, `media/` |
| Wachtwoord versleuteld met AES-256-GCM in de Android Keystore, QR-koppeling | `config/` |

## Bouwen
```bash
bash ../neon-rails/tools/setup-android-sdk.sh       # Android SDK (verse container)
./gradlew testDebugUnitTest                         # 60 tests
./gradlew assembleRelease                           # app/build/outputs/apk/release/app-release.apk
```
- **Release-signing:** het release-build leest `keystore.properties` met `tripcam-release.keystore`. Commit die twee bestanden nooit. Zonder deze keystore kan een nieuwe APK niet als update over de geïnstalleerde app heen.
- **Robolectric op een netwerk met rate limits:** download `android-all-instrumented-15-robolectric-13954326-i7.jar` naar een map en zet `ROBOLECTRIC_DEPS_DIR` op die map.

## Tests
- **Unit tests:**
  - VOX: drempel, debounce en nalooptijd.
  - Fail-safe: time-out, bevriezing, uitval van alleen het geluid en backoff.
  - G.711: referentiewaarden plus round-trip over alle codes.
  - WS-Security digest tegen een onafhankelijke referentie, en RTSP-digest tegen het voorbeeld uit RFC 2617.
  - QR-payload: round-trip en sabotage.
  - Parsen van SDP en SOAP, de geluidstijdlijn en het dB-niveau.
- **Integratietests met nep-camera's:**
  - Een RTSP-server met digest-authenticatie en een backchannel. De test controleert het volledige verloop DESCRIBE/SETUP/PLAY plus de RTP-pakketten.
  - Een ONVIF-server die de WS-Security digest zelf controleert.
- **UI-rooktest (Robolectric):** setup → demo → Meer/PTZ/nachtkastje/instellingen/debug → gesimuleerde uitval → alarm. Screenshots komen in `app/build/ui-shots/`.

## Nog niet op echte hardware getest
De ontwikkelomgeving zit niet op jullie thuisnetwerk. Deze onderdelen moeten nog met de echte Arenti P2Q geprobeerd worden:
- de RTSP-stream zelf, inclusief het audioformaat;
- PTZ via ONVIF;
- terugspreken: de P2Q biedt lokaal geen ONVIF-backchannel aan (vastgesteld met de diagnose). De experimentele modus via de gewone audiotrack moet nog getest worden;
- clip-opname.

Alle andere onderdelen zijn gebouwd en getest zoals hierboven beschreven.

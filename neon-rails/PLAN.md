# Neon Rails: het grote plan

**Werktitel van de vernieuwing: Neon Rails 4.0, "Last Mile"**
Opgesteld op 16 december 2026, vanaf build 3.63.0. Versie 2 van dit plan: uitgebreid met het speelplezier.

Dit document is het kompas voor de komende tijd. Elke nieuwe chat begint met dit plan en met `HANDOVER.md`.

## Leeswijzer

| Deel | Hoofdstukken | Waarover |
|---|---|---|
| **A. Waarom** | 1–3 | Visie, diagnose en de pijlers van speelplezier |
| **B. Het verhaal** | 4 | *Last Mile*: de stad, de crew, drie aktes |
| **C. Het spelen** | 5–12 | Speellussen, bewegen en stijl, de crew, klussen, wijken, de Warden, de eindeloze run, verrassingen |
| **D. Voortgang** | 13–15 | Beloningen, het Depot, opruimen |
| **E. Uiterlijk en gevoel** | 16–19 | Eerlijkheid, de nieuwe look, de renners, soepelheid, geluid |
| **F. Uitvoering** | 20–23 | Meten of het leuk is, planning, beslispunten, wat we niet doen |

## Besluiten tot nu toe (16 december)

- ✅ **De richting van het plan is goed**, inclusief het opruimen.
- ✅ **Het verhaal *Last Mile* is goed.** Het moet mooi geïntegreerd zijn, modern aanvoelen en beter worden.
- ✅ **De renners houden hun huidige omvang** (ongeveer 900.000 driehoeken). We gebruiken dat budget om ze mooier te maken, niet om ze lichter te maken.
- ✅ **De crew die in het Depot op de achtergrond rondhangt** krijgt een lichtere versie. Ze staan klein in beeld, dus dat zie je niet. Je eigen renner is altijd het volle model.
- ✅ **We beginnen met Fase 0 (fundament) en Fase 1 (licht en kleur).**
- ✅ **Het plan moet nog groter, met de nadruk op het speelplezier.** Daarom bestaat deze versie.

## Voortgang

| Versie | Wat | Status |
|---|---|---|
| 3.64 | Fase 0 (speellog, save-versie, feature-schakelaars) en Fase 1 (avondsfeer per wijk) | ✅ |
| 3.65 | Fase 2: stijlmeter met 5 niveaus, op de beat, "net op tijd" bukken, crashlabel, "bijna je record" | ✅ |
| 3.66 | Fase 3, deel 1: Courier Rank, save versie 2, Depot-menu (RUN · KAART · CREW · WINKEL + Vandaag), Logboek, NEON-woorden weg, rustiger HUD, nieuw resultaatscherm | ✅ |
| 3.67 | Fase 3, deel 2: power-ups 7 → 5, Booster weg (alles terugbetaald, save versie 3) | ✅ |
| 3.70 | Fase 4, deel 1: kaart van Lumen, 15 klussen van Akte 1 met sterren, Spoed / Achtervolging / Ontsnapping / Stijl, radioberichten, Kiko en Juno via het verhaal | ✅ |
| 3.70 | Fase 6, deel 1: contracten per wijk in de eindeloze run (3 doelen, gouden contract = +2 multiplier in de volgende wijk) | ✅ |
| 3.71 | Fase 6, deel 2: gebeurtenissen Thief Drone en Golden Hour, de bezorgketting | ✅ |
| volgende | Fase 4, deel 2: Escorte en Verkenning als echte mechaniek, stripscènes, tutorial wordt klus 1-1, set pieces (The Junction, The Tram, Crane Chase) | gepland |
| later | Bordkrachten → uiterlijk komt samen met de Hover Tricks; renners via het verhaal komt met Akte 1 (Fase 4), zodat er niets verdwijnt zonder iets beters ervoor terug | gepland |

Eerlijk erbij: het opsplitsen van `game.js` en `ui.js` uit Fase 0 doen we stap voor stap, met nieuwe modules (`style.js`, `rank.js`, `playlog.js`) in plaats van één grote verbouwing.

---

# Deel A. Waarom

## 1. De visie

> **Je bent Zip, koerier bij Last Mile, de laatste bezorgploeg van mensen in een stad die door drones wordt overgenomen.**
> **Met één zoemend pakketje rijd je wijk voor wijk de stad door. In elke wijk verzamel je een nieuw crewlid en verslaat je de Warden, tot je onder de stad het hart van het dronenetwerk bereikt.**
> **Elke run, ook de eindeloze, brengt je dichter bij dat doel, en de stad groeit mee met je voortgang.**

Eén zin voor het gevoel dat we willen: **"Nog één keer, want ik weet dat ik het kan, en ik wil zien wat er daarna komt."**

Alles in het spel moet één van drie dingen doen. Wat dat niet doet, gaat eruit of wordt samengevoegd:

1. **De run beter laten voelen**: bewegen, ritme, muziek, spanning, show.
2. **Het verhaal vooruit helpen**: de kaart, de klussen, de wijken, de crew.
3. **Laten zien dat je vooruitgaat**: rang, sterren, crew, het Depot, de stad die oplicht.

## 2. Diagnose: waarom het voelt als een "bij elkaar gelaten zooitje"

Dat gevoel klopt, en de oorzaak is goed aan te wijzen. Het spel is in 60+ versies gegroeid door steeds iets *toe te voegen*. Bijna niets is weggehaald of met andere onderdelen verbonden.

### 2.1 Te veel losse systemen, zonder rode draad

Op dit moment zijn er minstens **26 losse systemen** die elk een eigen scherm, beloning of teller hebben:

| Soort | Systemen |
|---|---|
| Voortgang | Missies (level = multiplier), Rail Pass (seizoenen + bonus), Trofeeën, Eindeloze ladders, Wijkmedailles, Bewegingen-meesterschap, Stickeralbum, NEON-woorden, Dagelijkse streak |
| Modi | Tap to Run, Daily Run, Weekly, Routes (35 + Hard), Story (8 × 3 hoofdstukken), Course Maker, Glitch-modus, Practice Yard |
| In de run | 7 power-ups, 3 items, signature-vaardigheid, bordkrachten, Hover Deck, Pulse-secties, Warden, wijkgimmicks, pakketjes, tag-team, Spare Cells, Neon Stars, Mystery Box, Glitch-deur, Coin Frenzy, FLOW |
| Extra | Fotomodus, snapverzoeken, highlight reel, deelkaart, ghost-runs, bordeditor |

Elk systeem afzonderlijk is prima gebouwd. Samen vertellen ze niets. Je verdient vijf soorten punten voor vijf soorten tellers, en geen daarvan zegt *waarom* je speelt.

### 2.2 Het verhaal zit verstopt en staat los van de rest

- De verhaalmodus zit diep weg: **ROUTES → STORY**.
- Elke renner heeft 3 hoofdstukken van twee zinnen. Die verhalen hebben niets met elkaar te maken (Zip bezorgt een pakketje, Rex zoekt zijn sjaal, Pip heeft een vos).
- De Warden is overal de eindbaas, maar zonder reden.
- Er zitten al goede haken in die niet worden uitgewerkt: Zips "pakketje zonder afzender dat zoemt", Juno's "lijn die niet zou moeten bestaan", en Byte als "weggelopen onderhoudsrobot".

### 2.3 Geen doel om naartoe te spelen

- De eindeloze run is de hoofdmodus, maar levert alleen een score en munten op.
- Munten gaan naar upgrades en renners. Die zijn daarna "gewoon gekocht" en veranderen weinig aan het spel.
- De stad is vanaf de eerste run helemaal open. Er valt niets te ontdekken of te verdienen.
- Na de run toont het spel een stapel tellers in plaats van één duidelijk "je bent hier, en dit is de volgende stap".

### 2.4 Het spelen zelf: goede onderdelen, maar geen opbouw

- **Er zit al veel vaardigheid in:** slingshot, ground pound, side flip, roof hop, last second, zig-zag, grinden, wall-runs, ledge grabs, FLOW en combo's.
  - Maar het spel *vertelt* je nauwelijks wanneer je iets knaps doet.
  - En het beloont het nauwelijks anders dan met punten die je niet ziet.
- **Alles komt willekeurig.** Een run heeft geen spanningsboog: geen opbouw, geen hoogtepunt, geen rustpunt.
- **De renners spelen bijna hetzelfde.** Het enige verschil is één vaardigheid die je eens per 70–90 seconden gebruikt.
- **Doodgaan voelt vaak "willekeurig".** Er komt veel tegelijk en je ziet niet altijd wat je raakte.

### 2.5 Het beeld is niet één stijl

Zie de screenshots in `docs/plan/`:

| Menu | Run (Downtown) | Run (Boardwalk) | Renners |
|---|---|---|---|
| ![](docs/plan/nu-menu.webp) | ![](docs/plan/nu-run.webp) | ![](docs/plan/nu-run-boardwalk.webp) | ![](docs/plan/nu-renners.webp) |

- **Drie stijlen door elkaar.** De stad is half foto-textuur en half geschilderd, de renners zijn gladde, plastic toon-poppetjes, en de interface is strak neon.
- **Grijs en vlak licht.** Overdag ligt er een lichtblauwe mist (`fog 0xa8cdea`) over alles. Een spel dat *Neon* Rails heet, ziet er meestal uit als een bewolkte dinsdagmiddag.
- **De renner valt weg in het menu.** De playknop staat midden op zijn lijf en de tegels bedekken zijn benen. *(Correctie 16 dec: een eerdere versie van dit plan zei dat de renner op treindaken buiten beeld viel en dat er een cyaan waas over het beeld lag. Dat kwam door de testopzet, niet door het spel.)*
- **De renners zelf.** Ze zijn technisch zwaar maar ogen stijf: een blokkerig hoofd, haar van kegels, weinig vorm in kleding en handen, en geen verschil tussen huid, stof en rubber. Het probleem is **ontwerp, materiaal en licht, niet detail**.
- **Een volle HUD.** Score, multiplier, munten, pauze, NEON-letters, volgende wijk, combo, FLOW, routedoelen, meldingen, vaardigheid en Hover Deck staan vaak tegelijk in beeld.

Alle acht wijken in 3.63, allemaal daglicht met witte mist:

![](docs/plan/nu-wijken.webp)

### 2.6 Wat juist heel goed is (en blijft)

- **De kern van het rennen:** banen wisselen, springen, rollen, treindaken, skyways en parkour-stapels.
- **De muziek:** een echte soundtrack met beat-sync, DJ-mixen en Pulse-secties. Dat maakt het spel bijzonder, en het wordt in dit plan een van de dragende delen van het speelplezier.
- **De wijken met eigen gimmicks** en de **Warden met een eigen aanval per wijk**.
- **Pakketjes en lockers.** Dat is precies het koeriersthema van het verhaal.
- **De Glitch-lagen.** Een prachtig, vreemd decor voor de finale.
- **De animaties** (sinds 3.35 doet de renner alles echt uit) en het gezichtssysteem.
- **De techniek eronder:** de streaming-audio, assist, toegankelijkheid en de foutschermen.

**Conclusie: we hoeven niet opnieuw te beginnen. We moeten kiezen, samenvoegen, verbinden, verdiepen en mooier maken.**

## 3. Wat maakt het leuk: de vijf pijlers van speelplezier

Elk onderdeel uit dit plan wordt getoetst aan deze vijf pijlers. Een nieuw idee dat er geen enkele raakt, bouwen we niet.

| # | Pijler | Wat de speler voelt | Hoe we het maken |
|---|---|---|---|
| 1 | **Flow** | "Ik zit erin, alles gaat vanzelf." | Strakke, vergevingsgezinde besturing, ritme op de muziek, een stijl-ketting die blijft lopen zolang jij goed speelt (H6) |
| 2 | **Meesterschap** | "Ik word beter, en het spel ziet dat." | Hoger risico = hogere beloning (de drie lijnen: grond, dak, lucht), perfecte timing, sterren, rivalen (H6, H8, H11) |
| 3 | **Verrassing** | "Wat is dat?! Dat had ik nog niet gezien." | Set pieces per wijk, gebeurtenissen in de eindeloze run, geheimen, HALO dat de stad ombouwt terwijl je rent (H9, H12) |
| 4 | **Doel** | "Nog één klus, dan kan ik naar de Warden." | De kaart, sterren, crew, het Depot dat voller wordt, contracten per wijk (H8, H13, H14) |
| 5 | **Show** | "Dat zag er vet uit." | Grote momenten met slow-motion, licht en muziek, mooie renners, fotomodus en highlights (H6.6, H16, H17) |

---

# Deel B. Het verhaal

## 4. *Last Mile*

### 4.1 De wereld

- **De stad heet Lumen.** Ze is gebouwd rond een oud metronet, de **Neon Rails**, en verdeeld in acht wijken langs één lange lijn. Het zijn de wijken die al in het spel zitten.
- **HALO** is een groot logistiekbedrijf dat de bezorging in de stad heeft overgenomen met een zwerm drones.
  - De drones scannen alles en iedereen.
  - De lichten van de stad gaan één voor één uit: wat HALO niet bezorgt, mag niet meer bewegen.
- **DISPATCH** is de stem van HALO: een poeslieve, overbeleefde computerstem die door de luidsprekers van de stad praat.
  - Ze "bedankt" je voor je medewerking terwijl ze een container op je af stuurt.
  - Zij is de vaste tegenspeler in de radioberichten, met humor.
- **De Warden** is HALO's handhaver: een gigantische gepantserde drone die achter elke wijk aan zit.
- **Last Mile** is de laatste bezorgploeg van mensen. Ze werken vanuit **het Depot**, een vergeten station onder het viaduct. Hun motto: *"Elke kilometer telt, vooral de laatste."*
- **Oma Ferro** is de oprichter van Last Mile. Ze is oud, zit achter de radio in het Depot en weet meer dan ze zegt.
  - Zij is jouw stem in de radio.
  - Zij geeft de klussen.
  - Zij plaagt Zip.

### 4.2 Het pakketje

Alles begint met wat Zips eerste hoofdstuk al aankondigt: **een pakketje zonder afzender dat zoemt.**

- Het pakketje blijkt de **Eerste Kaart** te bevatten: de originele besturingskaart van het metronet, van vóór HALO.
- Elke keer dat Zip het in een wijk naar de juiste locker brengt, wordt die wijk "teruggeschreven". Haar lichten gaan weer aan en HALO verliest er de controle.
- HALO wil het pakketje terug. Daarom komt de Warden.
- **Het pakketje groeit mee.** Per teruggeschreven wijk krijgt het een gloeiende lijn in de kleur van die wijk. Aan het eind van het verhaal draagt Zip een pakketje met acht kleuren op zijn rug, zichtbaar in de run en in het menu.

### 4.3 De crew

De renners worden niet meer met munten gekocht. Je **ontmoet** ze in hun eigen wijk en ze sluiten zich aan. Hun karakter en kracht blijven, maar hun verhaal hangt nu aan het grote verhaal, en ieder heeft een eigen kleine verhaallijn (*arc*).

| Wijk | Crewlid | Waarom ze meedoen | Hun eigen verhaallijn |
|---|---|---|---|
| 1. Downtown | **Zip** (start) | Krijgt het pakketje op zijn bureau | Van "ik bezorg alleen maar" naar "ik draag de stad" |
| 2. Old Town | **Kiko** | Haar skatecrew filmt de drones die het skatepark sluiten | Ze wil bewijzen dat de straat van iedereen is, en leert dat je het samen doet |
| 3. Harbor | **Juno** | Haar oude kaart toont een lijn die "niet zou moeten bestaan". Die staat op de Eerste Kaart. | De kaartlezer van de crew. Ontdekt dat haar opa de lijn heeft aangelegd. |
| 4. Neon Market | **Rex** | De markt wordt stilgelegd; Rex en zijn boxen zijn de laatste herrie in de wijk | Leert dat luid zijn iets anders is dan gehoord worden; organiseert het verzet van de markt |
| 5. Rooftop Line | **Nova** | Parkour op de daken, de enige plek zonder scanners | Werkt alleen, en leert vertrouwen op de crew |
| 6. Frost Line | **Mika** | Het ijs is HALO's koelopslag. Mika "leent" de route over de bevroren rails. | Grappenmaker die serieus wordt als de Frost Line op slot gaat |
| 7. Sunset Boardwalk | **Pip** | Pip en de vos wonen onder de pier, waar HALO wil bouwen | De vos blijkt overal een geheime route te kennen. Pip wordt de verkenner. |
| 8. The Foundry | **Byte** | Onderhoudsrobot B-7E van HALO zelf. Hij ziet de Eerste Kaart en kiest partij. | Van machine naar crewlid. Maakt de finale mogelijk. |

### 4.4 Drie aktes

**Akte 1: "First Drop"** (Downtown, Old Town, Harbor). *Leert de basis en het koerierswerk.*

- Zip krijgt het pakketje en de eerste Warden verschijnt.
- Kiko helpt hem door Old Town en Juno ontcijfert de kaart.
- **Einde van de akte:** in de haven blijkt het pakketje een sleutel. Op de Eerste Kaart staat een *achtste lijn onder de stad*. DISPATCH kondigt aan: *"Wij danken u voor uw interesse. Uw wijk wordt vanavond om 22:00 uur uitgeschakeld."*

**Akte 2: "Lights Out"** (Neon Market, Rooftop Line, Frost Line, Sunset Boardwalk). *Het netwerk slaat terug.*

- HALO legt een avondklok op en wijken gaan op zwart.
  - Spelmatig zijn de runs in deze akte donkerder en sneller, en drones zoeken je met zoeklichten.
  - Elke wijk die je terugschrijft, licht op de kaart en in het Depot weer op.
- Rex, Nova, Mika en Pip sluiten zich aan.
- **Halverwege de akte:** de Warden krijgt een upgrade ("Warden Mk II") en een tweede fase in elk gevecht.
- **Einde van de akte:** Byte loopt over met de toegangscode van de Foundry.

**Akte 3: "Under the City"** (The Foundry, daarna de Glitch-lagen). *De finale.*

- In de Foundry opent Byte **de breuk**, de Glitch die nu al in het spel zit. Die krijgt nu een verhaalreden: het is het binnenste van HALO's netwerk.
- De crew duikt laag voor laag naar beneden (Layer −1 tot −5), naar **de Kern**.
  - Op elke laag helpt één crewlid, met een stukje herinnering uit zijn eigen verhaallijn.
- **Finale in drie delen:**
  1. een ontsnapping door instortende lagen;
  2. de laatste Warden, in de Glitch-stijl, met alle trucs uit de wijken door elkaar;
  3. de bezorging in de Kern: een Pulse-sectie op het laatste nummer, waarin de hele crew meerent.
- **De onthulling:** de Warden was oorspronkelijk de *beschermer* van het metronet en is door HALO overgeschreven. Met de Eerste Kaart terug wordt hij weer zichzelf.

**Epiloog: "The Last Mile"**

- Lumen bij zonsopgang, met alle lichten aan.
- Het Depot zit vol met je crew. De Warden hangt als vriendelijke reus boven het station en tilt af en toe een trein voor je op.
- Ontgrendeld:
  - de **Free Run** over de hele lijn;
  - de **Night Shift** (moeilijke versie van elke klus);
  - **Glitch Depths** (eindeloos diep en hoog);
  - de **Courier Cup**: wekelijkse wedstrijden tegen de crew (zie H11.5).
- DISPATCH is niet weg. In de endgame stuurt ze een nieuwe handhaver: **de Auditor**, een snelle, gemene drone met eigen trucs. Zo blijft er een tegenstander.

### 4.5 Hoe het verhaal verteld wordt

- **Stripscènes van 3 tot 6 panelen**, met tekstballonnen en zonder stemmen.
  - De panelen worden in de engine gemaakt: renners in poses met de fotomodus-techniek, een district-achtergrond, een stripkader en effectwoorden ("WHAM!").
  - Ze bewegen een beetje: de camera schuift en de lichten flikkeren. Dat voelt modern zonder dat het een film wordt.
- **Kort.** Hooguit 20 seconden per scène, altijd over te slaan met één tik, en terug te kijken in het Logboek.
- **In de run zelf:** radioberichten in een balkje bovenin, met een portretje.
  - Oma Ferro, de crew en DISPATCH praten tegen je.
  - Eén bericht tegelijk, nooit midden in een gevaarlijk moment.
  - Hooguit één per 20 seconden.
  - Voorbeelden:
    - *OMA FERRO: "Locker is twee wissels verder, links. Niet treuzelen."*
    - *DISPATCH: "Uw snelheid is opgemerkt. Een begeleider is onderweg. Fijne dag!"*
    - *KIKO (na een lange grind): "Okay, dat was netjes. Niet dat ik onder de indruk ben."*
- **Reacties op hoe je speelt.** De crew reageert op jouw prestaties: een record, een perfecte Pulse of een bijna-botsing. Zo voelt het verhaal persoonlijk.
- **Toon:** licht, grappig en warm, zoals de huidige teksten ("Lands everything. Eventually."). Er staat wel echt iets op het spel: de lichten van de stad.

---

# Deel C. Het spelen

## 5. De speellussen: van 3 seconden tot 3 weken

Een spel is leuk als elke tijdschaal iets te bieden heeft:

| Lus | Duur | Wat je doet | Wat je ervoor terugkrijgt |
|---|---|---|---|
| **Moment** | 1–3 s | Ontwijken, springen, een truc, een grind | Geluid, trilling, een stijlpuntje, een munt |
| **Ketting** | 10–30 s | Moves aan elkaar rijgen zonder te struikelen | De stijlmeter loopt op, daarna FLOW (dubbele munten, een andere muzieklaag) |
| **Wijk** | 1–2 min | Door een wijk met aankomst, opbouw, piek en bezorging | Een bezorgbonus, contractdoelen afgevinkt, licht aan |
| **Run of klus** | 2–6 min | Een complete klus of een stuk eindeloze run | Sterren, een rangbalk die volloopt, een "volgende stap" |
| **Sessie** | 15–30 min | 3–6 klussen of runs | Een nieuwe wijk, crewlid, Warden of outfit |
| **Dagen** | 1–3 weken | Het verhaal uitspelen, daarna de endgame | Het einde van het verhaal, de Courier Cup, het Depot vol |

Bij elke lus moet je **binnen een paar seconden zien** dat je iets bereikt hebt. Een beloning die je niet ziet, bestaat niet.

## 6. Bewegen en stijl: de kern van het plezier

### 6.1 De besturing moet perfect voelen

Dit is het belangrijkste onderdeel van het hele plan: als de besturing niet lekker voelt, helpt geen verhaal.

- **Input-buffer van 150 ms.** Swipe je iets te vroeg (bijvoorbeeld naar beneden vlak voor de landing), dan voert het spel de beweging uit zodra het kan.
- **Coyote time van 100 ms.** Je kunt nog springen vlak nadat je van een dak of rand loopt.
- **Vergevingsgezinde botsingen.** Raak je een obstakel met een paar centimeter, dan wordt dat een struikeling of een "close call" in plaats van een crash. Het spel ziet alleen de hoek van een trein als hard.
- **Sneller wisselen.** Een baanwissel wordt iets sneller en met meer "snap". Wisselen in de lucht kan altijd.
- **Een nette swipe-herkenning.** Diagonaal swipen = de beweging die het meest bedoeld is, met een instelbare gevoeligheid (bestaat al).
- **Geen verborgen regels.** Wat er gevaarlijk uitziet, is gevaarlijk. Wat er veilig uitziet, is veilig.

### 6.2 Stijl: de nieuwe ketting

Nu zijn er een combo, FLOW, Coin Frenzy, trucpunten en meesterschap naast elkaar. Die worden **één systeem: Stijl**.

- **De stijlmeter** loopt op door alles wat knap is:
  - een truc (slingshot, side flip, roof hop, ground pound, zig-zag, last second);
  - grinden, een wall-run of een ledge grab;
  - een close call;
  - een perfecte Pulse-noot;
  - en, nieuw, **bewegen op de beat** (zie 6.4).
- **Vijf niveaus met namen** die bij een koerier passen: **ON TIME → QUICK → EXPRESS → PRIORITY → NEON**.
  - Elk niveau geeft een hogere multiplier op de score.
  - Elk niveau voegt een **laag aan de muziek** toe: drums, bas, synths, en op NEON het volle nummer met extra effecten.
  - Op **NEON** zit je in FLOW: dubbele munten, gloeiende linten achter de renner, en de stad reageert (lampen flitsen op de beat langs de baan).
- **Hoe je het verliest:**
  - de meter loopt langzaam leeg als je niets doet;
  - een struikeling kost één niveau;
  - een crash zet de meter op nul.
- **Op het scherm:** één kleine, strakke meter onder de score. De naam van het niveau verschijnt kort bij een niveau omhoog. Verder niets.

Zo wordt "goed spelen" iets wat je **hoort, ziet en voelt**, niet alleen een getal.

### 6.3 De drie lijnen: grond, dak, lucht

Elke wijk wordt opgebouwd met **drie lagen**, elk met een eigen risico en beloning:

| Lijn | Waar | Risico | Beloning |
|---|---|---|---|
| **Grond** | De rails | Laag: veel ruimte, vergevingsgezind | Gewone munten, veilig |
| **Dak** | Treindaken, containers, parkour-stapels, grind-rails | Middel: sprongen tussen daken, smalle randen | Meer munten, veel stijl, sneller naar de locker |
| **Lucht** | Skyways, wall-runs, drone-ketens, kicker-sprongen | Hoog: één fout en je valt terug naar de grond | Sterren, verborgen stickers, de beste stijl, snelkoppelingen |

- **De drie lijnen lopen door elkaar heen.** Op de grond zie je de weg naar boven (een ventiel, een ramp, een treinramp). Boven zie je waar je weer omlaag kunt.
- **Vallen is geen straf.** Je valt terug naar de lagere lijn en rent door. Je verliest alleen de bonus.
- **Een vakkundige speler blijft boven.** Het verschil tussen een gewone en een geweldige run zit erin dat je de hoge lijn vasthoudt. Dat is het hart van het meesterschap.

### 6.4 Op de beat

De muziek is ons sterkste wapen. We maken haar onderdeel van het spelen zonder dat het een ritmespel wordt:

- **Elke beweging die op de beat valt** (binnen een ruime marge van ongeveer 90 ms) geeft een kleine **"BEAT"-flits**, een extra stijlpuntje en een zacht accent in de muziek.
  - Wie het niet merkt, mist niets.
  - Wie het merkt, gaat vanzelf op de muziek spelen.
- **De obstakels staan al op het ritme.** De afstand tussen rijen obstakels wordt afgestemd op het tempo van het nummer (de BPM en het beatgrid in `manifest.json`). Natuurlijk ontwijken = op de beat bewegen.
- **Pulse-secties** blijven het hoogtepunt: dan *is* het even een ritmespel, met een duidelijk begin en eind.
- **Drops in de muziek** vallen op de grote momenten: de piek van een wijk, de Warden, een bezorging.

### 6.5 Nieuwe bewegingen (een paar, met mate)

We voegen alleen bewegingen toe die de drie lijnen verbinden:

| Beweging | Hoe | Waarvoor |
|---|---|---|
| **Wall Kick** | Tijdens een wall-run swipe je van de muur weg om naar een muur aan de overkant of naar een dak te springen | Langer in de luchtlijn blijven |
| **Rail Hop** | Tijdens het grinden springen naar een grind-rail in de baan ernaast | Grind-ketens, veel stijl |
| **Dive Roll** | In de lucht naar beneden swipen boven een rij munten: duik, rol, en ga door zonder snelheidsverlies | Snel terug naar de grond met behoud van stijl |
| **Hover Trick** | Op de Hover Deck: tijdens een sprong naar links/rechts/beneden swipen voor een kickflip, shove-it of grab. Netjes landen = stijl, slecht landen = struikelen. | Het bord wordt een stijl-instrument |

De bestaande zeven bewegingen blijven. Het scherm "Moves" verandert in een **Bewegingen-boek** in het Logboek, met per beweging een korte animatie, een oefenknop en je meesterschap.

### 6.6 De drie grote momenten krijgen een show

Drie momenten zijn de "kers op de taart" van het spel. Die krijgen allemaal:

- een halve seconde slow-motion;
- een camera die even draait of uitzoomt;
- een lichtgolf door de stad;
- een muzikale stinger.

| Moment | Wat er gebeurt |
|---|---|
| **Een bezorging** | De locker klapt open, het pakketje schiet erin, de lampen langs de baan floepen één voor één aan in de wijkkleur |
| **De Warden verslaan** | De Warden zakt vonkend in elkaar, de camera draait mee om de renner, de crew juicht via de radio |
| **NEON bereiken** | Een flits, de muziek gaat "open", de linten verschijnen en de stad pulseert mee |

## 7. De crew speelt elk anders

Nu verschillen de renners alleen in één vaardigheid. Straks heeft elk crewlid **een eigen speelstijl**: een vaste eigenschap (passief), een signature-vaardigheid (actief) en een meesterschapspad.

| Crewlid | Speelstijl | Passief (altijd) | Signature (actief, bestaat al) | Meesterschap (5 niveaus) |
|---|---|---|---|---|
| **Zip** | Allrounder, munten | Het pakketje valt niet los bij de eerste struikeling | **Express:** 8 s munten-magneet, elke munt telt dubbel | Langer, daarna ook een gratis bezorging per run |
| **Kiko** | Grinden en bord | Grinden bouwt sneller stijl op | **Kick Deck:** gratis Hover Deck-rit van 7 s | Hover Tricks leveren dubbele stijl op; daarna een tweede Kick Deck |
| **Juno** | Routes zien | Ziet de snelste lijn als een zwakke gouden streep | **Shortcut:** ruimt alle obstakels in de volgende 40 m op | Shortcut opent ook een verborgen route |
| **Rex** | Lucht en zweven | Iets langer in de lucht bij elke sprong | **Scarf Glide:** 8 s zwevende sprongen | Glide trekt munten aan; daarna een extra wall-run-tijd |
| **Nova** | Dakspecialist | Landt altijd veilig op een dak, ook als je net te kort springt | **Moon Jump:** 8 s supersprongen die munten opvegen | Roof Hops tellen dubbel |
| **Mika** | Rustig en precies | De stijlmeter loopt langzamer leeg | **Fresh Powder:** 6 s slow-motion en de ketting loopt niet leeg | Perfect-marge groter tijdens Pulse |
| **Pip** | Geheimen | Ziet verborgen stickers en sterren door muren heen | **Fox Frenzy:** +4 combo, de ketting loopt niet leeg en score x2 voor 8 s | De vos rent mee en pakt munten in de baan naast je |
| **Byte** | Brute kracht | Struikelen kost geen stijlniveau | **Overclock:** 5 s turbo die overal doorheen ramt | Overclock raakt ook de Warden |

- **Meesterschap** groeit door met dat crewlid te spelen. Op niveau 5 krijg je een **gouden outfit** en een eigen emote.
- **Tag-team** (bestaat al): na een high five neemt een ander crewlid het over. Straks krijg je bij de wissel ook een **duo-bonus**: één seconde de passieve eigenschap van beide. Zo wordt wisselen een tactische keuze.
- **Elke klus heeft een "aanbevolen crewlid"**, met een ster-doel dat met die renner makkelijker is. Zo heb je een reden om de hele crew te gebruiken.

## 8. Klussen: met de hand gemaakt, gevarieerd

### 8.1 Zeven soorten klussen

Nu zijn alle routes hetzelfde: ren X meter en haal 3 doelen. Straks zijn er **zeven soorten**, elk met een eigen gevoel:

| Soort | Wat je doet | Gevoel |
|---|---|---|
| **Bezorging** | Breng het pakketje van A naar de locker, onderweg pak je eventueel extra pakketjes | Het basiswerk, ontspannen |
| **Spoed** | Een tijdslimiet: haal de locker voor de klok afloopt. Rush pads en kortere lijnen zijn je vriend. | Haast, risico nemen |
| **Achtervolging** | Een HALO-drone heeft een pakketje gestolen. Haal hem in (blijf achter hem en tik hem aan met een sprong of een slingshot). | Jagen, de rollen omgedraaid |
| **Ontsnapping** | Drones jagen je op. Blijf voor ze uit, verstop je in tunnels, kies de route waar ze je niet zien. | Spanning, opgejaagd worden |
| **Stijl** | Haal een stijldoel: NEON bereiken, een grind van 200 m, een ketting van 15 trucs | Laten zien wat je kunt |
| **Ritme** | Een klus die vooral uit Pulse-secties bestaat, op een speciaal nummer | Muziek, flow |
| **Escorte** | Een crewlid rent naast je in een andere baan. Hou de baan voor hen vrij (drones rammen, obstakels verwijderen met een ground pound). | Samen, zorgen voor iemand |

Daarnaast: **de Warden** (H10) en **Verkenning** (vind een verborgen route of plek; alleen in sommige wijken).

### 8.2 Alle 40 klussen van het verhaal

Per wijk: 4 klussen + de Warden. De eerste klus van een wijk leert de wijkgimmick (het oude Practice Yard). Titels in het Engels, zoals in het spel.

**1. Downtown** (Zip) · gimmick: wissels en express-treinen

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 1-1 | First Drop | Bezorging (tutorial) | Wisselen, springen, rollen, de locker vinden |
| 1-2 | Switch Yard | Bezorging | De wissels: zie aan de pijl waar de express heen gaat |
| 1-3 | Rush Hour | Spoed | Rush pads en de daklijn |
| 1-4 | Signal Thief | Achtervolging | Een drone pakt het pakketje; haal hem terug |
| 1-W | **Warden: Overhead** | Warden | Het basisgevecht, 8 aanvallen |

**2. Old Town** (Kiko) · gimmick: slap switches, wall-runs, grind-rails

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 2-1 | Cobble Lines | Bezorging | Grinden en wall-runs leren |
| 2-2 | Take One | Stijl | Kiko filmt: haal QUICK en een grind van 50 m |
| 2-3 | Market Day | Bezorging | Drukke straten, een tram die door de wijk rijdt (set piece) |
| 2-4 | Park Closing | Escorte | Hou de baan vrij voor Kiko, die naar het skatepark rent |
| 2-W | **Warden: Curfew Bell** | Warden | Snellere lasers, de klokkentoren als decor |

**3. Harbor** (Juno) · gimmick: havenkraan, containers, parkour-stapels

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 3-1 | Container Climb | Bezorging | Parkour-stapels en ledge grabs leren |
| 3-2 | Lost Line | Verkenning | Vind de oude lijn van Juno's kaart (een verborgen zijspoor) |
| 3-3 | Crane Chase | Ontsnapping | De kraan jaagt containers achter je aan (set piece) |
| 3-4 | Tide Clock | Spoed | Haal de veerboot voor hij vertrekt |
| 3-W | **Warden: Dead Weight** | Warden | De container in je baan, plus een tweede fase |

**4. Neon Market** (Rex) · gimmick: drone-ketens, glazen muur, felle borden

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 4-1 | Bounce House | Bezorging | Drone-ketens leren |
| 4-2 | Lights Out | Ontsnapping | De markt gaat op zwart; zoeklichten jagen je |
| 4-3 | Loud & Clear | Ritme | Rex' boxen: een Pulse-klus op zijn eigen nummer |
| 4-4 | Night Parade | Stijl | Een parade van lampionnen en drijvende borden (set piece); haal EXPRESS |
| 4-W | **Warden: Hijack** | Warden | Het gekaapte baansignaal |

**5. Rooftop Line** (Nova) · gimmick: kicker-lancering, skyways, daken

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 5-1 | Warm-Up | Bezorging | Skyways en de luchtlijn |
| 5-2 | No Scanners | Ontsnapping | Blijf op de daken, waar de scanners je niet zien |
| 5-3 | The Gap | Stijl | De grote kickersprong over de stad (set piece) |
| 5-4 | Solo | Escorte | Nova wil het alleen doen; jij houdt haar route vrij |
| 5-W | **Warden: High Ground** | Warden | Nieuw: de Warden vliegt op dakhoogte en laat daken instorten |

**6. Frost Line** (Mika) · gimmick: ijsschotsen, sneeuw

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 6-1 | First Snow | Bezorging | IJsschotsen leren |
| 6-2 | Cold Storage | Verkenning | Vind de ingang van HALO's koelopslag |
| 6-3 | Avalanche | Ontsnapping | Een lawine van sneeuw en ijs rolt achter je aan (set piece) |
| 6-4 | Fresh Powder | Stijl | Mika's halfpipe-run: grinden en trucs |
| 6-W | **Warden: Deep Freeze** | Warden | Twee banen bevriezen, plus een tweede fase |

**7. Sunset Boardwalk** (Pip) · gimmick: open zee, stoomventielen, de pier

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 7-1 | Pier Pressure | Bezorging | Ventielen en hoge sprongen |
| 7-2 | Follow the Fox | Verkenning | Volg de vos naar zijn geheime routes |
| 7-3 | Rollercoaster | Stijl | Een stuk van de achtbaan als baan (set piece) |
| 7-4 | Den Secret | Escorte | Breng Pip en de vos veilig naar het hol |
| 7-W | **Warden: High Tide** | Warden | Nieuw: getijdengolven over twee banen |

**8. The Foundry** (Byte) · gimmick: blast doors, gesmolten metaal

| # | Titel | Soort | Waar het om draait |
|---|---|---|---|
| 8-1 | Reboot | Bezorging | Blast doors leren |
| 8-2 | Firmware Free | Ontsnapping | HALO wil Byte terughalen; ontsnap met Byte |
| 8-3 | The Pour | Spoed | Gesmolten metaal stroomt over de banen (set piece) |
| 8-4 | Access Code | Ritme | Byte kraakt de deur op het ritme |
| 8-W | **Warden: Meltdown** | Warden | Onder- en bovenlaag-sweep, gesmolten banen |

**Finale: Under the City** (5 klussen in de Glitch-lagen)

| # | Titel | Waar het om draait |
|---|---|---|
| F-1 | The Breach | De duik door de breuk, Layer −1 |
| F-2 | Upside Down | Op de kop rennen (bestaande twist), met Nova |
| F-3 | Low Signal | Blackout en lage zwaartekracht, met Juno's kaart als enige licht |
| F-4 | Collapse | Ontsnapping door instortende lagen |
| F-5 | **The Core** | Het eindgevecht met de Warden en de laatste bezorging |

### 8.3 Sterren per klus

Elke klus heeft drie sterren:

1. **★ Bezorgd:** de klus gehaald.
2. **★ Doel:** een wijkspecifiek doel, zoals "3 wall-runs" of "geen enkele struikeling".
3. **★ Meester:** een pittig doel, vaak met de luchtlijn of een hoog stijlniveau.

En in de endgame een vierde, **gouden ster**, voor de Night Shift-versie.

### 8.4 Rivalen: de crew zet tijden neer

Elke klus heeft een **tijd en score van een crewlid** om te verslaan, zoals *"Nova: 1:12,4 · 48.200"*.

- Die worden gespeeld als **ghost-run** (de ghosts bestaan al): je ziet het crewlid als doorzichtige figuur naast je rennen.
- Versla je ze, dan krijg je een opmerking via de radio (*NOVA: "...Oké. Nog een keer."*) en een **rivaalsticker**.
- Je eigen beste run wordt ook bewaard als ghost.

Zo is er een tegenstander die altijd beschikbaar is, offline.

## 9. Wijken: eigen karakter en set pieces

### 9.1 Elke wijk heeft vijf dingen

1. **Een eigen sfeer**: licht, kleur en muziek (zie H17).
2. **Een gimmick** die alleen daar voorkomt (bestaat grotendeels).
3. **Een set piece**: een met de hand gebouwd stuk van 150–300 m dat je onthoudt (zie 9.2).
4. **Een verzamelobject** dat bij het verhaal hoort (zie 9.3).
5. **Een Warden-variant** (zie H10).

### 9.2 Set pieces

Set pieces zijn de "wauw"-momenten. Ze komen in de klussen en, af en toe, in de eindeloze run.

| Wijk | Set piece | Wat er gebeurt |
|---|---|---|
| Downtown | **The Junction** | Vijf express-treinen worden tegelijk omgeleid; de pijlen boven de banen knipperen in volgorde. Jij leest het patroon en vindt de vrije baan. |
| Old Town | **The Tram** | Een oude tram rijdt mee in de baan naast je, met mensen die zwaaien. Je springt op zijn dak en rent door de marktkramen. |
| Harbor | **Crane Chase** | De kraan rijdt mee langs de kade en laat containers achter je vallen. Elke container wordt een nieuw platform. |
| Neon Market | **Night Parade** | Een parade van lampionnen en drijvende borden zweeft over de baan. Je rent over de borden, op de muziek. |
| Rooftop Line | **The Gap** | Het viaduct houdt op. De kicker lanceert je over een kloof van 80 m, in slow-motion, met de stad onder je. |
| Frost Line | **Avalanche** | Een sneeuwwolk rolt achter je aan; de camera kijkt even achterom. Ijsschotsen breken en je moet vooruit. |
| Sunset Boardwalk | **Rollercoaster** | De rails lopen de achtbaan op: een looping-achtige bocht (de wereld kantelt) en een lange afdaling met munten. |
| The Foundry | **The Pour** | Gietlepels kantelen boven de baan; banen gloeien rood en worden even onbegaanbaar. |

### 9.3 Verzamelobjecten

Per wijk één soort, gekoppeld aan een crewlid. Een complete verzameling geeft iets **zichtbaars in het Depot**:

| Wijk | Object | Voor wie | Wat het oplevert |
|---|---|---|---|
| Downtown | HALO-scanners saboteren (spring erop) | Zip | Een HALO-trofee aan de muur van het Depot |
| Old Town | Graffiti-tags (ren langs de muur) | Kiko | Een skate-ramp in het Depot |
| Harbor | Kaartstukken | Juno | Een grote kaartenwand |
| Neon Market | Boxen laten knallen | Rex | Een DJ-booth (en een extra nummer in het Depot) |
| Rooftop Line | Vlaggen op de daken | Nova | Een klimmuur |
| Frost Line | IJskristallen | Mika | Een ski-rek en sneeuw in een hoek |
| Sunset Boardwalk | Schelpen (de vos wijst ze aan) | Pip | Een vossenhol met de vos erin |
| The Foundry | Onderdelen | Byte | Een werkbank waar Byte aan zichzelf sleutelt |

De bestaande **stickers** blijven, als verborgen beloning op lastige plekken: 4 per wijk, ook voor de Foundry.

## 10. De Warden: echte eindbaasgevechten

Nu is de Warden één patroon van 8 aanvallen, met een variant in 4 wijken. Straks is elk gevecht een **eindbaasgevecht met fases**, een eigen decor en een eigen nummer.

### 10.1 De opbouw van elk gevecht

1. **Aankondiging:** het radiobericht van DISPATCH (*"Een begeleider is onderweg."*), een sirene, en de muziek wisselt naar het Warden-nummer.
2. **Fase 1:** het basispatroon met de wijktruc, 6 aanvallen.
3. **Overgang:** de Warden wordt geraakt door iets uit de wijk (de kraan, een blast door, een lawine) en verandert van vorm of kleur.
4. **Fase 2:** sneller, met één nieuwe aanval, 6 aanvallen.
5. **Genadeslag:** een moment waarop *jij* aanvalt. De Warden zakt even naar je toe en jij springt hem met een slingshot of ground pound op zijn kop. Daarna de show (6.6).

### 10.2 Per wijk

| Wijk | Naam | Fase 1 | Overgang | Fase 2 |
|---|---|---|---|---|
| Downtown | Overhead | Lasers per baan, laag en hoog | Een express rijdt hem aan | Lasers in snelle paren |
| Old Town | Curfew Bell | Lasers + een rinkelende bel die de schermrand laat trillen | De klokkentoren valt | Een draaiende laser die door alle banen zwiept |
| Harbor | Dead Weight | Containers in je baan | De kraan grijpt hem | Containers die *ook* je baan in rollen |
| Neon Market | Hijack | Gekaapt baansignaal | Rex' boxen overbelasten hem | Lichtborden die nep-veilige banen tonen |
| Rooftop Line | High Ground | Laat daken instorten | Hij botst tegen een watertoren | Vliegt laag en maait daklagen weg |
| Frost Line | Deep Freeze | Twee banen bevriezen | Een ijsplaat breekt onder hem | IJspegels vallen in een patroon |
| Sunset Boardwalk | High Tide | Getijdengolven over twee banen | Een golf slaat hem omver | Golven met een wal van stoom |
| The Foundry | Meltdown | Onder- en bovenlaag-sweep | Hij valt in een gietlepel | Gloeiende banen plus sweeps |
| Finale | The Core | Alle trucs door elkaar | De crew valt aan | Een Pulse-gevecht op de beat |

### 10.3 Eerlijk en leesbaar

- **Elke aanval wordt aangekondigd** met een kleur, een geluid en een lichtlijn op de grond, een tel van tevoren.
- **De eerste keer dat een nieuwe aanval komt,** staat er een korte hint.
- **Wie faalt in een Warden-klus,** begint opnieuw bij de start van fase 2 als fase 1 al gehaald was (een checkpoint).

## 11. De eindeloze run 2.0: "Shifts"

De eindeloze run (**Free Run**) blijft de kern voor korte sessies, maar krijgt een doel en een vorm.

### 11.1 Elke wijk is een stuk van je dienst

- **Elke wijk heeft een herkenbaar ritme van ongeveer 900 m:**

  | Fase | Wat er gebeurt | Gevoel |
  |---|---|---|
  | **Aankomst** (0–150 m) | Overgang door een tunnel of een gimmick-entree, wijkbanner | Ademhalen, nieuwe plek |
  | **Opbouw** (150–500 m) | Normale patronen, het pakketje verschijnt, de wijkgimmick komt voor het eerst | Ritme vinden |
  | **Piek** (500–800 m) | Een Pulse-sectie of een set piece, of (eens per twee wijken) de Warden | Spanning, show |
  | **Bezorging** (800–900 m) | De locker, de bezorgbonus, een radiobericht | Beloning |

- **Een "regisseur"** in `world.js` plant deze momenten en zorgt dat er nooit twee grote dingen tegelijk gebeuren.
- **De muziek volgt dezelfde opbouw.** De DJ-mixer in `tracks.js` kan al met `hold`, `drop` en `slam` werken. De drop valt op de Piek.

### 11.2 Contracten per wijk

- Bij binnenkomst in een wijk krijg je **een contract: 3 korte doelen voor die wijk.** Bijvoorbeeld: *"Bezorg zonder struikelen · 2 Roof Hops · 30 munten op de daklijn"*.
- **Elk gehaald doel geeft direct XP en munten,** met een klein vinkje in beeld.
- **Haal je alle drie, dan word je opgewaardeerd tot een gouden contract:** de volgende wijk heeft een hogere multiplier.

Zo heb je in elke minuut van de eindeloze run iets om naartoe te werken.

### 11.3 Het pakketje is de rode draad

- Je draagt altijd een pakketje. Bezorg het in de locker van de volgende wijk voor een **bezorgketting**:
  - 1 bezorging: ×1,
  - 2 op rij: ×1,5,
  - 3 op rij: ×2, enzovoort.
- Valt het los (bij een struikeling), dan kun je het terugpakken. Dat bestaat al.
- **Een gemiste bezorging breekt de ketting,** maar niet de run.

### 11.4 Gebeurtenissen die de run veranderen

Af en toe, nooit tegelijk met de Warden of een Pulse, gebeurt er iets onverwachts. Dat geeft verrassing.

| Gebeurtenis | Wat er gebeurt | Hoe lang |
|---|---|---|
| **HALO Lockdown** | Scanners zwiepen over de banen; blijf uit hun licht of de drone komt dichterbij | 20 s |
| **Black-out** | De wijk valt uit; alleen neon, je zaklamp en de lichten van treinen | Tot de volgende tunnel |
| **Thief Drone** | Een drone pikt je munten en vliegt weg; haal hem in voor een dubbele terugbetaling | 15 s |
| **Express Rush** | Drie express-treinen achter elkaar; ruimte op de daken | 10 s |
| **Crew Relay** | Een crewlid staat langs de baan met een extra pakketje; pak het aan in volle vaart | 1 moment |
| **Rain** (Neon Market, Downtown) | Natte straten, spiegelingen, iets minder grip bij het wisselen | De hele wijk |
| **Golden Hour** | De zon zakt achter de stad; alle munten zijn even goud (×2) | 15 s |
| **HALO Construction** | HALO bouwt de stad om: obstakels vliegen in, zakken uit de lucht of rollen op hun plek (bestaat deels) | 20 s |

### 11.5 Endgame en wedstrijden

- **Free Run met de hele crew en tag-team.**
- **Night Shift:** elke klus in een moeilijke versie (de huidige Hard-routes), met een gouden ster.
- **Glitch Depths:** zo diep en zo hoog mogelijk door de lagen, met records per laag.
- **De Courier Cup:** elke week een toernooi van drie klussen tegen de ghosts van de crew.
  - Elk crewlid zet een tijd neer; die tijden worden elke week strakker.
  - Win je de cup, dan krijg je een trofee in het Depot en een uniek item (een trail, een sticker of een bordontwerp).
- **De Auditor** (zie 4.4) verschijnt in de endgame met eigen trucs.
- **Course Maker** blijft, onder de kaart bij "Eigen routes".

## 12. Verrassing en geheimen

- **Verborgen routes:** in elke wijk minstens twee plekken waar een onopvallende ingang (een open garagedeur, een gat in een hek, een ventiel achter een container) naar een geheime lijn leidt, met sterren of een sticker. Pip ziet ze altijd.
- **Easter eggs:** kleine grapjes in de stad die je alleen ziet als je goed kijkt. Bijvoorbeeld DISPATCH-reclameborden die je met een sprong omgooit, of de vos die op onverwachte plekken langs de baan zit.
- **Zeldzame momenten:** een gouden trein (1 op de 50 runs) die je naar een munten-tunnel brengt, of een vallende ster die je kunt vangen voor een wens (een gratis revive).
- **De crew verrast je:** soms staat een crewlid op een dak en gooit je een power-up toe, of rent een stukje mee.
- **Het Depot verandert:** na elke akte komt er iets nieuws in het Depot (een feestje na Akte 1, avondklok-verlichting in Akte 2, de Warden aan het plafond na de finale).

---

# Deel D. Voortgang en beloning

## 13. De voortgang: één rang, sterren, munten

### 13.1 De kaart van Lumen is het hart van het spel

Het hoofdmenu wordt **het Depot** met daarachter **de kaart**:

- **Het Depot** is de achtergrond van het menu: een station met je renner groot in beeld en je crew eromheen (zie H14).
- **De kaart** is een metrolijn-schema van Lumen met acht stations en de Glitch eronder.
  - grijs en donker = nog niet bereikt;
  - knipperend = je bent hier;
  - opgelicht in de wijkkleur = teruggeschreven.
- Tik op een station voor de klussen, je sterren, je rivaaltijden en de verzamelobjecten van die wijk.

### 13.2 Sterren openen de stad

- Het Warden-gevecht van een wijk gaat open bij **8 van de 12 sterren** van die wijk.
- Een Warden verslaan schrijft de wijk terug: het crewlid sluit zich aan en het volgende station gaat open.
- Je kunt dus doorspelen zonder alles perfect te doen. Wie alles perfect wil, heeft een volgend doel.

### 13.3 De stad groeit mee

**De eindeloze run gaat alleen door wijken die je al hebt teruggeschreven.**

- Na Akte 1 rent de eindeloze run door 3 wijken, na Akte 2 door 7, na de Foundry door alle 8.
- Nieuwe wijken voelen weer nieuw, met hun eigen muziek, gimmick en Warden. Zo blijven ze een beloning.
- De Glitch-deur in de eindeloze run verschijnt pas na de finale.

### 13.4 Eén rang, één munt

| Nu | Straks |
|---|---|
| Missie-level, Rail Pass-tiers, ladders, medailles, XP | **Courier Rank** (1–50): één balk die vol loopt van *alles* wat je doet |
| Munten, NEON-woorden, Neon Stars, stickers, bits | **Munten** (voor upgrades en uiterlijk) + **Sterren** (voor de kaart) |

**Courier Rank:**

- Je krijgt XP voor afstand, bezorgingen, contracten, sterren, opdrachten en Vandaag.
- Elke rang geeft iets zichtbaars:
  - **+1 multiplier** (dat vervangt het huidige missie-level);
  - een outfit, een bordontwerp, een trail of een upgrade-korting;
  - om de 5 rangen iets groots: een emote, een Depot-decoratie of een seizoensset (uit de oude Rail Pass).
- Na elke run toont het resultaatscherm **één balk**: *"Rank 12 · 72% → nog 1 run"*.

**Opdrachten** (de huidige missies, versimpeld):

- Altijd 3 tegelijk, ze voeden de rang.
- Ze zijn gekoppeld aan waar je bent in het verhaal, zoals *"Grind 200 m in Old Town"*.

**Munten** gaan naar:

- **upgrades** van de vijf power-ups en de Hover Deck (zes niveaus, zoals nu);
- **outfits en borden** in de winkel;
- **Depot-decoratie** (een bank, planten, lampen, posters);
- **consumables:** Hover Deck en Head Start.

### 13.5 Vandaag

Eén kaart in het Depot voor alles wat dagelijks is:

- **Dagroute:** voor iedereen dezelfde baan (de huidige Daily Run).
- **3 dagtaken**, waaronder af en toe een fotomodus-opdracht (de huidige snapverzoeken).
- **Streak-teller**, met een beloning op dag 3, 7, 14 en 30.
- In het weekend krijgt de dagroute de **regel-twist** van de huidige Weekly.

### 13.6 Het beloningsritme

Om ervoor te zorgen dat je altijd ergens bijna bent, houden we dit ritme aan:

| Hoe vaak | Wat je krijgt |
|---|---|
| Elke 5–10 seconden | Munten, een stijlpuntje, een geluidje |
| Elke 30–60 seconden | Een contractdoel, een niveau in de stijlmeter, een truc-melding |
| Elke run (2–5 min) | Een stuk rangbalk, sterren of een rivaal verslagen |
| Elke sessie (15–30 min) | Een rang omhoog, een nieuwe wijk, crewlid of Depot-ding |
| Elke week | De Courier Cup, de weekend-twist, een streak-beloning |

## 14. Het Depot: je voortgang in één beeld

Het Depot is de plek waar je je voortgang **ziet** in plaats van leest.

- **Je renner** staat groot in het midden (ongeveer 55% van de schermhoogte), zonder knop over het lijf.
- **Je crew** hangt eromheen en doet dingen:
  - Kiko skatet op haar ramp;
  - Rex staat achter zijn DJ-booth;
  - Juno bestudeert de kaartenwand;
  - Byte sleutelt aan zichzelf;
  - Pip slaapt met de vos.

  Ze zijn de lichtere versie van de modellen (zie H17.6).
- **Oma Ferro** zit achter de radio en geeft de klussen.
- **Wat je verzamelt** (H9.3) komt in het Depot te staan.
- **Na elke akte verandert het Depot** (H12).
- **Tik op een crewlid** om met ze te praten (een korte zin, die verandert met het verhaal) en om ze te kiezen.
- **De camera** vliegt vloeiend van het Depot naar de kaart, de winkel of de baan. Het voelt als één ruimte, niet als losse schermen.

## 15. Opruimen: wat blijft, wat samengaat, wat weggaat

Uitgangspunt: **je bestaande voortgang gaat nooit verloren.** De save wordt omgezet (versie 2). Alles wat je hebt verdiend, houd je of wordt omgerekend.

| Systeem nu | Besluit | Wat er met je voortgang gebeurt |
|---|---|---|
| Story (8 × 3) | **Wordt de campagne** (8 wijken × 5 klussen + de finale) | Gehaalde hoofdstukken tellen als sterren in die wijk |
| Routes (35 + Hard) | **Samengevoegd in de klussen**; Hard wordt Night Shift | Behaalde balken worden sterren |
| Missies + level | **Opdrachten + Courier Rank** | Je level wordt je startrang |
| Rail Pass + bonus | **Opgaan in Courier Rank**; seizoenssets worden rangbeloningen | Alles wat je hebt blijft van jou; XP telt mee voor de rang |
| Trofeeën, ladders, wijkmedailles | **Eén Logboek** met tabbladen | Behouden; geclaimde beloningen blijven |
| Combo, FLOW, Coin Frenzy | **Eén stijlmeter** met 5 niveaus (H6.2) | – |
| Bewegingen-meesterschap | **Bewegingen-boek** in het Logboek | Behouden |
| Stickeralbum | **Verborgen stickers in de klussen**, ook voor de Foundry | Bestaande stickers blijven |
| NEON-woorden | **Weg** (letters uit de HUD) | Uitbetaald in munten |
| Daily Run + dagtaken + Weekly + streak | **Eén kaart: Vandaag** | Streak blijft |
| Renners kopen | **Crew via het verhaal** | Wie je al had, blijft van jou en speelt mee in Free Run |
| 7 power-ups | **5:** Magneet, Jetpack, Springveren, Schild, Mystery Box. Score x2 gaat op in de stijlmeter, Turbo en Slow-Mo worden vaardigheden van Byte en Mika. | Upgrades worden in munten teruggegeven |
| 3 items | **Hover Deck + Head Start** blijven, de Booster gaat weg | Boosters worden munten |
| Bordkrachten | **Borden worden uiterlijk + Hover Tricks** (bordeditor blijft) | Borden blijven van jou |
| Tag-team | **Blijft**, met de duo-bonus (H7) | – |
| Practice Yard | **Opgenomen in de klussen** (de eerste klus per wijk) | – |
| Glitch-deur in de eindeloze run | **Pas na de finale** | Wie de Glitch al kent, houdt de Glitch-modus |
| Fotomodus, highlights, deelkaart, ghosts | **Blijven** | – |
| Course Maker | **Blijft**, onder de kaart | Eigen routes blijven |

Wat dit oplevert:

- Het hoofdmenu gaat van **12 tegels naar 4 knoppen**: **RUN** (groot), **KAART**, **CREW** en **WINKEL**, plus het kaartje **Vandaag** en een icoon voor Logboek en Instellingen.
- De HUD gaat van ongeveer **9 elementen naar 4 vaste elementen + 1 contextvak** (H17.7).

---

# Deel E. Uiterlijk en gevoel

## 16. Eerlijk en vergevingsgezind

Een spel is pas leuk als je het gevoel hebt dat het jouw schuld was als je verliest, en dat je de volgende keer kunt winnen.

- **Zie wat je raakte.** Bij een crash bevriest het beeld een halve seconde. Het obstakel licht op en er verschijnt één woord: *"TRAIN"*, *"LOW BARRIER"* of *"OVERHEAD"*.
- **Snel opnieuw.** Van crash naar nieuwe start binnen 2 seconden: één tik op *Opnieuw*. In een klus start je direct opnieuw, zonder menu.
- **"Je was bijna"-informatie.** *"Nog 40 m tot je record"*, *"1 ster gemist: 3 Roof Hops (2/3)"*. Dat trekt je terug voor nog een keer.
- **Moeilijkheid per wijk, niet per meter.**
  - De snelheid stijgt per wijk.
  - Na elke Piek volgt een rustiger stuk.
  - De regisseur zet nooit twee lastige patronen direct achter elkaar.
- **Assist blijft** (topsnelheid, een extra struikeling, een langere revive-tijd), en klussen hebben een **"Makkelijker"**-knop na drie keer falen. Die geeft nog steeds de ster ★ Bezorgd, maar niet ★ Meester.
- **Vaste patronen leren.** Een obstakelpatroon heeft altijd dezelfde vorm, zodat je het herkent. Nieuwe patronen worden in een veilige situatie geïntroduceerd.

## 17. De nieuwe look

### 17.1 Stijl: "Neon in de avond"

Eén zin voor alle beslissingen: **gestileerd, warm en gloeiend: een moderne stripstad in de avond, waar neon de held is.**

### 17.2 Licht en kleur per wijk

Geen grijze middag meer. Elke wijk krijgt een eigen vaste sfeer die tijdens een run langzaam van avond naar nacht gaat:

| Wijk | Lucht | Accent | Gevoel |
|---|---|---|---|
| Downtown | Diep blauw, net na zonsondergang | Cyaan | Strak, koel, glas |
| Old Town | Amber, gouden uur | Geel | Warm, gezellig, baksteen |
| Harbor | Oranje natriumlicht, groenige zeemist | Groen | Industrieel, ruw |
| Neon Market | Nacht met regen, natte straten | Magenta | Druk, glimmend |
| Rooftop Line | Volle zonsondergang boven de daken | Oranje | Vrij, hoog |
| Frost Line | Bleke ochtendschemer, sneeuw | IJsblauw | Stil, fris |
| Sunset Boardwalk | Roze en paarse zonsondergang boven zee | Perzik | Zomer, ontspannen |
| The Foundry | Rokerig rood | Oranje gloed | Heet, gevaarlijk |
| De Glitch-lagen | Zwart met kleur per laag | Per laag | Vreemd, digitaal |

Wat er technisch verandert:

- **Mist** in de kleur van de horizon, minder dik, en vooral laag bij de grond (hoogtemist).
- **Een kleurcorrectie per wijk** (een LUT): meer contrast, diepe schaduwen en verzadigde accenten.
- **Tone mapping en bloom opnieuw afgesteld,** zodat neon echt gloeit en de rest niet verbleekt.
- **Natte reflecties** in Neon Market en Downtown (een eerste versie bestaat: `_reflOn`).
- **Lichtbronnen die je ziet:** straatlampen met een zachte lichtkegel, treinkoplampen die over de baan schijnen, borden die kleur op de grond werpen.
- **De verandering van avond naar nacht** maakt dat lange runs er anders uitzien dan korte. Na de bezorging gaan de lichten van de wijk aan (H6.6).

### 17.3 De stad

- **Eén materiaalfamilie.** Na de lichtpass beoordelen we de gevels opnieuw. Foto-achtige texturen die eruit springen, worden in de geschilderde stijl overgeschilderd. Liever duidelijke vormen dan veel ruis.
- **Leesbaarheid:**
  - gevaar is altijd warm (rood of oranje) en met een helder silhouet;
  - munten en beloningen zijn altijd goud of cyaan;
  - de achtergrond is rustiger en donkerder dan de baan.
- **Leven in de stad:** mensen op de perrons die reageren als je langsrent (wijzen, filmen, juichen bij een truc), vogels, katten, de vos, en HALO-drones die patrouilleren.
- **HALO is zichtbaar:** blauwe scanners, afzettingen en reclame van DISPATCH. Na het terugschrijven van een wijk zijn die weg en staan er graffiti van Last Mile.

### 17.4 De renners: van plastic poppetjes naar echte personages

**Afspraak met de gebruiker (16 december):** de renners houden hun huidige omvang (ongeveer 900.000 driehoeken). Dat budget gebruiken we om ze **mooier** te maken, niet lichter. Het moet een moderne, verzorgde 3D-stijl worden.

Meer driehoeken alleen maakt een figuur niet mooier: dat is nu te zien. De winst komt uit ontwerp, vormen, materialen, licht en beweging. Het grote budget zetten we in **waar je het ziet**: het gezicht, de handen, de haarlokken en de stofplooien.

**Stap 1. Een stijlgids voor de crew.**

- **Verhoudingen:**
  - een gestileerde tiener-held: hoofd ongeveer 1/5 van de lichaamslengte (nu groter en blokkerig);
  - langere benen, wat grotere handen en schoenen voor een duidelijke actie-houding.
- **Silhouet-test:** elke renner moet als zwart silhouet herkenbaar zijn:
  - Zip: grote koerierstas en visor;
  - Kiko: beanie en skateboard op de rug;
  - Nova: hoge paardenstaart;
  - Rex: wapperende sjaal;
  - Juno: pet met kaartkoker;
  - Byte: monitorhoofd met antenne;
  - Mika: snowboardbril en dikke jas;
  - Pip: vossencapuchon met staarten.
- **Kleuren:** per renner 3 hoofdkleuren + 1 gloeikleur, afgestemd op de wijkkleuren.
- **Ontwerpschetsen** van alle 8 (in de engine, voor/zij/achter). De gebruiker keurt ze goed vóór er gebouwd wordt.

**Stap 2. Materialen en shader.**

- Een eigen gestileerde shader:
  - zachte overgangen in 2 of 3 lichtstappen;
  - warme huid met een rode zweem in de schaduw (nep-subsurface);
  - stof mat met plooien, rubber en plastic met een kleine glans, metaal met een scherpe glans, en gloeiende accenten die echt licht geven;
  - een dunne, gelijkmatige inktlijn.
- **Ambient occlusion ingebakken** in de vertexkleuren van het volle model (oksels, kraag, tussen de vingers), zodat de figuur niet "plat" is.
- **Een randlicht in de wijkkleur** (bestaat) en een zacht "fill"-licht van voren, zodat het gezicht altijd leesbaar is.

**Stap 3. Opnieuw beeldhouwen** met de bestaande `tools/sculpt`-pijplijn, op dezelfde hoge resolutie, maar met betere vormen:

- **Haar:** losse lokken met richting, volume en puntjes in plaats van kegels, met beweging via de bestaande veren (`spring.js`).
- **Gezicht:** eenvoudiger en expressiever.
  - Duidelijke vormen voor wenkbrauwen, ogen en mond, zodat de uitdrukking ook op afstand leesbaar is.
  - Het systeem dat al bestaat (knipperen, kijken naar gevaar, schrikken, grijnzen) blijft en wordt beter zichtbaar.
- **Kleding:** echte kledingvormen met lagen (jas over shirt, open rits, opgerolde mouwen), naden, stiksels en plooien op logische plekken.
- **Handen en schoenen:** iets groter en gestileerder, met echte vingers, nagels en knokkels, en zolen met profiel.
- **Accessoires die bewegen:** tas, sjaal, paardenstaart, vossenstaarten, capuchon-oren en riemen.

**Stap 4. Animatie.**

- **Rennen:** een nieuwe looprit met meer gewicht: het lijf leunt naar voren, de armen pompen en het hoofd stuitert iets.
- **Bewegingen:** anticipatie en landing bij springen, rollen en wisselen, en de nieuwe bewegingen uit H6.5.
- **Per crewlid een eigen loopje:** Kiko loom, Nova licht en snel, Rex stoer, Byte mechanisch, Pip op de bal van de voet, Mika glijdend, Juno met de kaart in de hand, Zip met de tas.
- **Gezichten in de run:** gefocust bij hoge snelheid, een grijns bij een truc, schrik bij een close call (bestaat in basis, wordt sterker).

**Stap 5. In beeld brengen.**

- **Menu:** de renner staat als held in het Depot (H14).
- **In de run:** de renner neemt nu ongeveer een vijfde van de schermhoogte in (sinds 3.38). Dat houden we zo; we controleren na de nieuwe modellen of hij goed leesbaar blijft.
- **Contactschaduw:** een zachte, donkere schaduw onder de voeten, zodat hij op de grond *staat*.

**Werkwijze.** Eerst **alleen Zip**. Daarna zetten we oud en nieuw naast elkaar in het menu, in de run, dichtbij en ver weg. Pas als de gebruiker zegt "dit is beter", doen we de andere zeven.

### 17.5 De Warden, DISPATCH en HALO

- **De Warden** krijgt dezelfde zorg:
  - een duidelijk "gezicht" (zijn camera-oog) dat reageert: rood bij een aanval, flikkerend als hij geraakt wordt;
  - een tweede vorm per fase;
  - en aan het eind een vriendelijke vorm.
- **HALO-drones** krijgen één herkenbare huisstijl: wit en blauw, strak en klinisch. Dat staat tegenover de warme, rommelige stijl van Last Mile.
- **DISPATCH** krijgt een icoon: een glimlachend lichtgevend logo dat op borden en schermen in de stad verschijnt.

### 17.6 De crew in het Depot

Afspraak: je eigen renner is altijd het volle model. De crewleden die in het Depot op de achtergrond rondhangen, krijgen een lichtere versie (automatisch afgeleid van het volle model). Ze staan klein in beeld, dus dat zie je niet. Zo past het in het geheugen van de telefoon.

### 17.7 Interface: rustig en modern

- **Eén UI-kit.**
  - Afgeronde panelen met een donker glas-effect.
  - Eén lettertype-familie, drie maten koppen en één accentkleur per scherm (de kleur van de huidige wijk).
  - Iconen in één lijnstijl.
  - Knoppen die veren als je erop drukt (bestaat deels).
- **HUD in de run** (maximaal 4 vaste elementen + 1 contextvak):
  - linksboven: de score en de stijlmeter eronder;
  - rechtsboven: munten en pauze;
  - rechtsonder: de vaardigheid, met een ring die volloopt;
  - linksonder: de Hover Deck;
  - bovenin het midden: één contextvak. Dat toont de wijk, het contract, het pakketje en de afstand tot de locker, de Warden-balk of een radiobericht. Altijd maar één tegelijk.
  - **Meldingen** zoals een close call, een truc of een contractdoel komen in één rij onder het contextvak, nooit midden in beeld en hooguit één tegelijk.
- **Resultaatscherm,** in deze volgorde:
  1. de score (groot), met de beste momenten (highlight reel);
  2. de rangbalk die volloopt;
  3. het volgende doel (*"Nog 2 sterren tot de Warden van Old Town"*);
  4. de knoppen *Opnieuw* en *Naar de kaart*;
  5. de details klapbaar daaronder.

### 17.8 "Juice": het gevoel van elke actie

- **Elke actie krijgt** een duidelijk geluid, een klein camera-effect en een korte trilling, afgestemd op elkaar en nooit te veel.
- **De drie grote momenten** krijgen een show (H6.6).
- **Overgangen tussen menu en run zijn vloeiend:** de camera vliegt van het Depot de baan op, zonder zwart scherm.
- **Snelheid voel je:** windlijnen, een iets bredere blik bij hoge snelheid, en de stijlmeter die meetrilt.

## 18. Soepelheid en techniek

Een mooie ervaring is ook een *soepele* ervaring. Het spel is nu niet traag. Dat moet zo blijven, ook met alles wat erbij komt.

| Wat | Doel | Nu (te meten) |
|---|---|---|
| Framerate in de run | Stabiel 60 fps op de telefoon van de gebruiker, zonder haperingen bij wijkwissels | Meten met de in-game fps-teller en een frame-tijdlog |
| Koude start tot menu | Onder 8 seconden | Meten |
| Menu → run | Onder 1 seconde, zonder zwart scherm | Meten |
| Crash → nieuwe run | Onder 2 seconden | Meten |
| Muziek | Nooit uitval (de "Music check" blijft) | 1 sessie zonder uitval gemeld |

Wat we daarvoor doen:

- **Frame-tijdlog** in de debugmodus: de langste frames per run, met de oorzaak (laden, shader compileren, GC).
- **Voorladen tijdens tunnels:** de volgende wijk wordt in stukjes opgebouwd terwijl je door de tunnel rent, en shaders worden vooraf gecompileerd.
- **Code opsplitsen:** `game.js` (ongeveer 4.000 regels) en `ui.js` (ongeveer 2.150 regels) worden kleinere modules: run, speler, stijl, power-ups, regisseur, HUD, Depot, kaart, klussen en resultaat.
- **Opruimen:** uitgeschakelde systemen gaan echt uit de code, niet alleen uit het menu.
- **Save-omzetting met tests:** een testscript zet een volle oude save om (alle systemen gebruikt) en controleert dat er niets verloren gaat.

## 19. Geluid en muziek

- **De muziek blijft het paradepaardje.** Eisen:
  - nooit uitval (dat werk loopt door);
  - elke wijk een eigen nummer (bestaat).
- **Nieuw:**
  - **Lagen per stijlniveau** (H6.2): de muziek bouwt op met hoe goed je speelt. Dat vraagt per nummer een paar losse lagen (stems). Waar die er niet zijn, gebruiken we filters (een gesloten filter bij een laag niveau dat opengaat bij NEON) en extra drums uit de synth (`music.js`).
  - **De drop valt op de Piek** van een wijk (H11.1).
  - **Stingers** bij strippanelen, een bezorging, de Warden en een wijk die oplicht.
  - **Een eigen nummer voor het Depot,** dat rustig is en per akte verandert.
- **Radioberichten** krijgen een kort "radiopiepje" en een bliepje-stem per personage (zoals in klassieke avonturenspellen), maar geen echte stem.
- **HALO klinkt klinisch** (zachte gongs, vriendelijke computerstem-bliepjes). **Last Mile klinkt warm** (skateboardgeluiden, gejuich, de radio).

---

# Deel F. Uitvoering

## 20. Hoe we meten of het leuk is

"Leuk" is te toetsen. Voor elke fase doen we:

- **Een speeltest-protocol:** de gebruiker speelt een vaste reeks (bijvoorbeeld de eerste drie klussen en twee eindeloze runs) en beantwoordt vijf vragen:
  1. Wist je steeds wat je moest doen?
  2. Voelde een crash eerlijk?
  3. Wat was het leukste moment?
  4. Wat was saai of irritant?
  5. Wilde je nog een keer?
- **Een lokaal speellogboek** (alleen op de telefoon, nooit verstuurd):
  - waar runs eindigen en waardoor;
  - hoe vaak je een klus opnieuw probeert;
  - welke sterren het vaakst gemist worden;
  - hoe lang sessies duren.

  In Instellingen → Over komt een knop om dit als tekst te kopiëren en te delen in de chat.
- **Een plezier-checklist per nieuw onderdeel.** Welke van de vijf pijlers raakt het (H3)? Is het leesbaar? Is het eerlijk? Is het kort genoeg?
- **Automatische tests:** de bestaande testreeks plus nieuwe tests voor de save-omzetting, de regisseur (nooit twee grote momenten tegelijk), de klussen (elke klus uitspeelbaar door de testbot) en de framerate.

## 21. De planning

Elke fase wordt opgeleverd als één of meer versies met een APK, volgens de vaste releaseroutine. Elke fase heeft een duidelijke **"Klaar als"**. Pas dan gaan we door.

### Fase 0: Fundament (3.64–3.66) · ongeveer 1–2 sessies

*Doel: veilig kunnen verbouwen.*

- Nulmeting op de telefoon van de gebruiker: fps, laadtijd en Music check (screenshot uit Instellingen).
- Een frame-tijdlog in de debugmodus en het lokale speellogboek (H20).
- `game.js` en `ui.js` opgesplitst in modules, zonder dat er aan het spel iets verandert.
- Een omzettingsscript voor save versie 2, met een test op een volle oude save.
- Een **feature-schakelbord** in de code, zodat oude systemen stap voor stap uit kunnen.

**Klaar als:** het spel identiek speelt, alle bestaande tests groen zijn en de save-test slaagt.

### Fase 1: Licht en kleur (3.70) · ongeveer 1–2 sessies

*Doel: in één keer een veel mooier spel, zonder dat er iets aan het spel verandert.*

- Een vaste sfeer per wijk (H17.2) in plaats van de grijze dag.
- Hoogtemist, een LUT per wijk, tone mapping en bloom opnieuw afgesteld.
- Een sterker randlicht en een fill-licht op de renner, plus een contactschaduw.
- Camera: renner groter in beeld, en meeschuiven op daken en skyways.

**Klaar als:** screenshots naast de nulmeting in `docs/plan/` duidelijk mooier zijn (oordeel van de gebruiker) en de fps niet lager is.

### Fase 2: Besturing en stijl (3.80) · ongeveer 2–3 sessies

*Doel: het spelen zelf voelt strakker en lonender, nog vóór het grote verbouwen.*

- Input-buffer, coyote time en vergevingsgezinde botsingen (H6.1).
- Combo, FLOW en Coin Frenzy worden **de stijlmeter** met 5 niveaus en muzieklagen (H6.2).
- **Op de beat** (H6.4).
- "Zie wat je raakte" en "je was bijna" (H16).

**Klaar als:** de gebruiker zegt dat het lekkerder speelt, en een crash nooit meer "willekeurig" voelt.

### Fase 3: Opruimen en de nieuwe lus (4.0) · ongeveer 3–4 sessies

*Doel: van zooitje naar één spel.*

- Menu → **het Depot** (eerste versie: renner groot, 4 knoppen, Vandaag).
- **Courier Rank** vervangt missie-level, Rail Pass en ladders.
- **Het Logboek** in één scherm, **Vandaag** in één kaartje.
- Systemen eruit of samengevoegd volgens H15, met de save-omzetting.
- De **nieuwe HUD** en het **nieuwe resultaatscherm**.

**Klaar als:** een nieuwe speler binnen 10 seconden snapt wat hij moet doen, en een bestaande save zonder verlies overkomt.

### Fase 4: De kaart en Akte 1 (4.1) · ongeveer 4–5 sessies

*Doel: het verhaal en het doel om naartoe te spelen staan er.*

- **De kaart van Lumen** met 8 stations; de eerste 3 zijn speelbaar.
- **Het klussen-systeem** met de zeven soorten (H8.1), sterren en rivaal-ghosts.
- **Akte 1:** 15 klussen (H8.2), met set pieces The Junction, The Tram en Crane Chase.
- **Het stripscène-systeem** en de radioberichten, met Oma Ferro en DISPATCH.
- **De tutorial wordt klus 1-1.**
- **Kiko en Juno als crew,** met hun passieve eigenschap (H7).
- **De eindeloze run alleen door teruggeschreven wijken,** met het bezorgmoment en de lichten die aangaan.

**Klaar als:** je Akte 1 van begin tot eind kunt spelen en na elke sessie weet wat de volgende stap is.

### Fase 5: De nieuwe renners (4.2–4.3) · ongeveer 4–6 sessies

*Doel: de crew wordt het mooiste van het spel.*

- **Stijlgids en ontwerpschetsen** van alle 8. De gebruiker keurt ze goed.
- **Zip als prototype** (H17.4): vormen, haar, gezicht, kleding, shader, looprit, op het volle budget.
- **Vergelijking oud en nieuw.** De gebruiker beslist.
- **De andere 7 renners,** elk met een eigen loopje en bewegende accessoires.
- **De lichtere Depot-versies** voor de achtergrond.

**Klaar als:** de gebruiker vindt dat de renners niet meer "buiten de boot" vallen, maar het hoogtepunt zijn.

### Fase 6: Shifts en Akte 2 (4.4–4.5) · ongeveer 5–6 sessies

- **De regisseur** in `world.js`, met het wijkritme en de muziek-drop op de Piek (H11.1).
- **Contracten per wijk** en de **bezorgketting** (H11.2–11.3).
- **Gebeurtenissen** in de eindeloze run (H11.4).
- **De Warden in fases,** met de ontbrekende varianten (H10).
- **Nieuwe bewegingen** (H6.5) en de **verzamelobjecten** (H9.3) met het Depot dat voller wordt.
- **Akte 2:** 20 klussen, de avondklok, Rex, Nova, Mika en Pip, en de set pieces Night Parade, The Gap, Avalanche en Rollercoaster.

**Klaar als:** een eindeloze run een herkenbare spanningsboog heeft en Akte 2 van begin tot eind speelbaar is.

### Fase 7: Akte 3, de finale en de endgame (4.6–4.7) · ongeveer 4–5 sessies

- **De Foundry en Byte,** met de set piece The Pour.
- **De finale:** vijf klussen in de Glitch-lagen en The Core.
- **De onthulling van de Warden** en de epiloog.
- **Endgame:** Free Run met tag-team, Night Shift, Glitch Depths, de Courier Cup en de Auditor.
- **De tweede ronde van de look:** gevels die nog uit de toon vallen, de Warden en HALO in de nieuwe stijl.

**Klaar als:** het verhaal een einde heeft waar de gebruiker trots op is, en er daarna nog weken genoeg te doen is.

### Fase 8: Polijsten (4.8+)

- **Een volledige speeltest** van nieuw spel tot epiloog, met een lijst van alles wat schuurt.
- **Verrassing en geheimen** (H12) aanvullen waar het nog stil is.
- **Toegankelijkheid opnieuw nagelopen:** kleurenblind, grote HUD, linkshandig en assist.
- **Een Nederlandse vertaling** van alle verhaalteksten.
- **Store-materiaal** in de nieuwe stijl.

### Overzicht

```
Fase 0  Fundament                ██░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░
Fase 1  Licht & kleur            ░░██░░░░░░░░░░░░░░░░░░░░░░░░░░░░
Fase 2  Besturing & stijl        ░░░░███░░░░░░░░░░░░░░░░░░░░░░░░░
Fase 3  Opruimen + nieuwe lus    ░░░░░░░████░░░░░░░░░░░░░░░░░░░░░
Fase 4  Kaart + Akte 1           ░░░░░░░░░░░█████░░░░░░░░░░░░░░░░
Fase 5  Nieuwe renners           ░░░░░░░░░░░░░░░░██████░░░░░░░░░░
Fase 6  Shifts + Akte 2          ░░░░░░░░░░░░░░░░░░░░░░██████░░░░
Fase 7  Akte 3 + endgame         ░░░░░░░░░░░░░░░░░░░░░░░░░░░░████
Fase 8  Polijsten                (daarna)
```

Fase 5 (de renners) kan deels parallel lopen: de stijlgids en het prototype van Zip kunnen al tijdens Fase 3 en 4.

## 22. Open beslispunten

Deze vragen moeten beantwoord zijn vóór de fase waar ze bij horen:

| # | Vraag | Voor fase |
|---|---|---|
| 1 | Mag de eindeloze run alleen door ontgrendelde wijken gaan? Een nieuwe speler ziet dan eerst minder van de stad. | 4 |
| 2 | Moeten de nieuwe personages (Oma Ferro, DISPATCH, de Auditor) erin, of houden we het bij de crew en de Warden? | 4 |
| 3 | De stijlmeter met muzieklagen: oké dat de muziek "dunner" begint en voller wordt als je goed speelt? | 2 |
| 4 | De "Makkelijker"-knop na drie keer falen in een klus: wel of niet? | 4 |
| 5 | Moet het verhaal ook in het Nederlands, of blijft het spel Engels? | 8 |

## 23. Wat we bewust níet doen

- **Geen online functies, accounts of betalingen.** Het spel blijft volledig offline en eerlijk: alles wordt verdiend.
- **Geen namen, personages, stijl of muziek uit bestaande spellen.** Alles blijft origineel.
- **Geen nieuw systeem zonder dat er een oud systeem in opgaat of verdwijnt,** tenzij het de verhaallijn of de run zelf beter maakt. Dat is de les van 3.0–3.63.
- **Geen modellen versimpelen ten koste van het uiterlijk.** De renners houden hun budget en worden mooier.
- **Geen lange filmpjes of lappen tekst.** Het verhaal wordt verteld in korte strips, de radio en het Depot.

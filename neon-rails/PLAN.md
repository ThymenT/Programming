# Neon Rails: het grote plan

**Werktitel van de vernieuwing: Neon Rails 4.0, "Last Mile"**
Opgesteld op 16 december 2026, vanaf build 3.63.0.

Dit document is het kompas voor de komende tijd. Het beschrijft:

- waarom het spel nu als een losse verzameling voelt;
- hoe we er één samenhangend spel van maken, met een verhaal en een duidelijk doel om naartoe te spelen;
- hoe het er mooier uit gaat zien, met de renners voorop;
- in welke volgorde we het bouwen, en wanneer elke stap af is.

Elke nieuwe chat begint met dit plan en met `HANDOVER.md`.

---

## 1. De visie in drie zinnen

> **Je bent Zip, koerier bij Last Mile, de laatste bezorgploeg van mensen in een stad die door drones wordt overgenomen.**
> **Met één zoemend pakketje rijd je wijk voor wijk de stad door. In elke wijk verzamel je een nieuw crewlid en verslaat je de Warden, tot je onder de stad het hart van het dronenetwerk bereikt.**
> **Elke run, ook de eindeloze, brengt je dichter bij dat doel, en de stad groeit mee met je voortgang.**

Alles in het spel moet één van drie dingen doen. Wat dat niet doet, gaat eruit of wordt samengevoegd:

1. **Het verhaal vooruit helpen** (de kaart, de klussen, de wijken, de crew).
2. **De run beter laten voelen** (bewegen, ritme, muziek, spanning).
3. **Jou laten zien dat je vooruitgaat** (rang, sterren, crew, de stad die oplicht).

---

## 2. Diagnose: waarom het voelt als een "bij elkaar gelaten zooitje"

Dat gevoel klopt, en de oorzaak is goed aan te wijzen. Het spel is in 60+ versies gegroeid door steeds iets *toe te voegen*. Bijna niets is weggehaald of met andere onderdelen verbonden.

### 2.1 Te veel losse systemen, zonder rode draad

Op dit moment zijn er minstens **26 losse systemen** die elk een eigen scherm, beloning of teller hebben:

| Soort | Systemen |
|---|---|
| Voortgang | Missies (level = multiplier), Rail Pass (seizoenen + bonus), Trofeeën, Eindeloze ladders, Wijkmedailles, Bewegingen-meesterschap, Stickeralbum, NEON-woorden, Dagelijkse streak |
| Modi | Tap to Run, Daily Run, Weekly, Routes (35 + Hard), Story (8 × 3 hoofdstukken), Course Maker, Glitch-modus, Practice Yard |
| In de run | 7 power-ups, 3 items, signature-vaardigheid, bord-krachten, Hover Deck, Pulse-secties, Warden, wijkgimmicks, pakketjes, tag-team, Spare Cells, Neon Stars, Mystery Box, Glitch-deur |
| Extra | Fotomodus, snapverzoeken, highlight reel, deelkaart, ghost-runs, bordeditor |

Elk systeem afzonderlijk is prima gebouwd. Samen vertellen ze niets. Je verdient vijf soorten punten voor vijf soorten tellers, en geen daarvan zegt *waarom* je speelt.

### 2.2 Het verhaal zit verstopt en staat los van de rest

- De verhaalmodus zit diep weg: **ROUTES → STORY**.
- Elke renner heeft 3 hoofdstukken van twee zinnen. Die verhalen hebben niets met elkaar te maken (Zip bezorgt een pakketje, Rex zoekt zijn sjaal, Pip heeft een vos).
- De Warden is overal de eindbaas, maar zonder reden.
- Er zitten al goede verhaalhaken in, maar die worden niet uitgewerkt:
  - Zips "pakketje zonder afzender dat zoemt";
  - Juno's "lijn die niet zou moeten bestaan";
  - Byte als "weggelopen onderhoudsrobot".

### 2.3 Geen doel om naartoe te spelen

- De eindeloze run is de hoofdmodus, maar levert alleen een score en munten op.
- Munten gaan naar upgrades en renners. Die zijn daarna "gewoon gekocht" en veranderen weinig aan het spel.
- De stad is vanaf de eerste run helemaal open. Er valt niets te ontdekken of te verdienen.
- Na de run toont het spel een stapel tellers in plaats van één duidelijk "je bent hier, en dit is de volgende stap".

### 2.4 Het beeld is niet één stijl

Zie de screenshots in `docs/plan/`:

| Menu | Run | Op een treindak | Renners |
|---|---|---|---|
| ![](docs/plan/nu-menu.webp) | ![](docs/plan/nu-run.webp) | ![](docs/plan/nu-run-dak.webp) | ![](docs/plan/nu-renners.webp) |

- **Drie stijlen door elkaar.**
  - De stad is half foto-textuur en half geschilderd.
  - De renners zijn gladde, plastic toon-poppetjes.
  - De interface is strak neon.

  Ze horen niet bij elkaar.
- **Grijs en vlak licht.** Overdag ligt er een lichtblauwe mist (`fog 0xa8cdea`) over alles. Kleuren verbleken, de diepte verdwijnt en de neon heeft niets om tegen te gloeien. Een spel dat *Neon* Rails heet, ziet er meestal uit als een bewolkte dinsdagmiddag.
- **De renner valt weg.**
  - In het menu staat de playknop midden op zijn lijf en bedekken de tegels zijn benen.
  - In de run is hij klein. Op een treindak staat hij zelfs buiten beeld (zie *Op een treindak*).
- **De renners zelf.**
  - Ze zijn technisch enorm zwaar (ongeveer 900.000 driehoeken en 35 MB per renner).
  - Toch ogen ze stijf: blokkerig hoofd, haar van kegels, weinig vorm in kleding en handen, en geen materiaalverschil tussen huid, stof en rubber.

  Het probleem is dus **ontwerp en belichting, niet detail**.
- **Een volle HUD.** In één screenshot staan negen losse elementen tegelijk: score, multiplier, munten, pauze, NEON-letters, volgende wijk, high-five-melding, wijkmedaille, vaardigheid, magneet en hoverboard. Plus een cyaan scherm-tint.

### 2.5 Wat juist heel goed is (en blijft)

- **De kern van het rennen:** banen wisselen, springen, rollen, treindaken, skyways.
- **De muziek:** een echte soundtrack met beat-sync, DJ-mixen en Pulse-secties. Dat maakt het spel bijzonder.
- **De wijken met eigen gimmicks** en de **Warden met een eigen aanval per wijk**.
- **Pakketjes en lockers.** Dat is precies het koeriersthema waar het verhaal om draait.
- **De Glitch-lagen.** Een prachtig, vreemd einde voor het verhaal.
- **De techniek eronder:** de streaming-audio, de assist-opties, de toegankelijkheid en de foutschermen.

**Conclusie: we hoeven niet opnieuw te beginnen. We moeten kiezen, samenvoegen, verbinden en mooier maken.**

---

## 3. De drie pijlers van 4.0

| Pijler | Wat het betekent | Hoe je het merkt |
|---|---|---|
| **1. Eén verhaal, één kaart** | De stad Lumen is een metrokaart. Elke wijk is een station met klussen, een crewlid en een Warden-gevecht. | Je opent het spel en ziet meteen waar je bent en wat de volgende stap is. |
| **2. Eén soepele lus** | Rennen → beloning → rang omhoog → nieuwe wijk of klus. Eén rang, één munt, sterren. | Na elke run zie je één balk vollopen, en die betekent iets. |
| **3. Eén stijl** | "Neon in de avond": warme of donkere luchten, gloeiende accenten, renners in dezelfde stilering als de stad, en een rustige HUD. | Het ziet eruit als één spel, en de renner is de held van elk beeld. |

---

## 4. Het verhaal: *Last Mile*

### 4.1 De wereld

- **De stad heet Lumen.** Ze is gebouwd rond een oud metronet, de **Neon Rails**, en verdeeld in acht wijken langs één lange lijn. Het zijn de wijken die al in het spel zitten.
- **HALO**, een groot logistiekbedrijf, heeft de bezorging in de stad overgenomen met een zwerm drones. De drones scannen alles en iedereen, en de lichten van de stad gaan één voor één uit: wat HALO niet bezorgt, mag niet meer bewegen.
- **De Warden** is HALO's handhaver: een gigantische gepantserde drone die achter elke wijk aan zit.
- **Last Mile** is de laatste bezorgploeg van mensen. Ze werken vanuit **het Depot**, een vergeten station onder het viaduct. Hun motto: *"Elke kilometer telt, vooral de laatste."*

### 4.2 Het pakketje

Alles begint met wat Zips eerste hoofdstuk al aankondigt: **een pakketje zonder afzender dat zoemt.**

- Het pakketje blijkt de **Eerste Kaart** te bevatten: de originele besturingskaart van het metronet, van vóór HALO.
- Elke keer dat Zip het in een wijk naar de juiste locker brengt, wordt die wijk "teruggeschreven". Haar lichten gaan weer aan en HALO verliest er de controle.
- HALO wil het pakketje terug. Daarom komt de Warden.

Zo heeft elke bezorging, elk Warden-gevecht en elke nieuwe wijk een **reden**.

### 4.3 De crew: elke renner wordt een personage in hetzelfde verhaal

De renners worden niet meer met munten gekocht. Je **ontmoet** ze in hun eigen wijk en ze sluiten zich aan. Hun bestaande karakter en kracht blijven, maar hun verhaal hangt nu aan het grote verhaal.

| Wijk (station) | Crewlid | Waarom ze meedoen | Gimmick van de wijk | Warden-variant |
|---|---|---|---|---|
| 1. Downtown | **Zip** (start) | Krijgt het pakketje op zijn bureau | Wissels: een express wordt naar een andere baan gezet | Basisgevecht (8 aanvallen) |
| 2. Old Town | **Kiko** | Haar skatecrew filmt de drones die het skatepark sluiten; ze wil laten zien dat de straat van iedereen is | Slap switches, wall-runs | Basis + snellere lasers |
| 3. Harbor | **Juno** | Haar oude kaart toont een lijn die "niet zou moeten bestaan". Die lijn staat ook op de Eerste Kaart. Zij kan de kaart lezen. | Havenkraan met container | Container valt in je baan |
| 4. Neon Market | **Rex** | De markt wordt stilgelegd. Rex en zijn boxen zijn de laatste herrie in de wijk. | Drone-ketens, glazen muur | Gekaapt baansignaal |
| 5. Rooftop Line | **Nova** | Parkour op de daken, de enige plek zonder scanners. Ze kent de route boven de stad. | Kicker-lancering, skyways | Vliegt over de daken mee |
| 6. Frost Line | **Mika** | Het ijs is HALO's koelopslag. Mika "leent" de route over de bevroren rails. | IJsschotsen | Twee banen bevriezen |
| 7. Sunset Boardwalk | **Pip** | Pip en de vos wonen onder de pier, waar HALO wil bouwen. De vos weet altijd een tweede uitgang. | Open zee, stoomventielen | Nieuw: getijdengolf over twee banen |
| 8. The Foundry | **Byte** | Onderhoudsrobot B-7E van HALO zelf. Hij ziet de Eerste Kaart en kiest partij. | Blast doors | Onder- en bovenlaag-sweep |

De Warden-varianten voor Harbor, Frost, Neon Market en Foundry bestaan al. Voor de andere vier wijken komt er een eigen variant (Old Town, Rooftop, Boardwalk; Downtown houdt het basisgevecht).

### 4.4 Drie aktes

**Akte 1: "First Drop"** (Downtown, Old Town, Harbor). *Leert de basis en het koerierswerk.*

- Zip krijgt het pakketje en de eerste Warden verschijnt.
- Kiko helpt hem door Old Town en Juno ontcijfert de kaart.
- **Einde van de akte:** in de haven blijkt het pakketje een sleutel. Op de Eerste Kaart staat een *achtste lijn onder de stad*.

**Akte 2: "Lights Out"** (Neon Market, Rooftop Line, Frost Line, Sunset Boardwalk). *Het netwerk slaat terug.*

- HALO legt een avondklok op: wijken gaan op zwart. Spelmatig worden de runs in deze akte donkerder en sneller, met meer drones.
- Rex, Nova, Mika en Pip sluiten zich aan. Elke wijk die je terugschrijft, licht op de kaart op.
- **Einde van de akte:** Byte loopt over met de toegangscode van de Foundry.

**Akte 3: "Under the City"** (The Foundry, daarna de Glitch-lagen). *De finale.*

- In de Foundry opent Byte **de breuk**, de Glitch die nu al in het spel zit. Die krijgt nu een verhaalreden: het is het binnenste van HALO's netwerk.
- De crew duikt laag voor laag naar beneden (in de verhaalversie Layer −1 tot −5), naar **de Kern**.
- **Finale:** de laatste Warden, in de Glitch-stijl, met alle trucs uit de wijken door elkaar. Zip bezorgt het pakketje in de Kern.
- **De onthulling:** de Warden was oorspronkelijk de *beschermer* van het metronet en is door HALO overgeschreven. Met de Eerste Kaart terug wordt hij weer zichzelf.

**Epiloog: "The Last Mile"**

- Lumen bij zonsopgang, met alle lichten aan.
- Het Depot zit vol met je crew.
- Je ontgrendelt de **Free Run** over de hele lijn (zie 5.6), de **Night Shift** (de moeilijke versie van elke klus) en het **Glitch-diepterecord**.

### 4.5 Hoe het verhaal verteld wordt

- **Stripscènes van 3 tot 5 panelen**, met tekstballonnen en zonder stemmen. De panelen worden in de engine gemaakt: renners in poses met de fotomodus-techniek, een district-achtergrond en een stripkader. Dat past bij de stijl en houdt de APK klein.
- **Kort.** Hooguit 15 seconden per scène, altijd over te slaan met één tik.
- **In de run zelf:** korte radioberichten van de crew in een balkje bovenin. Bijvoorbeeld *JUNO: "Locker is twee wissels verder, links!"*. Eén tegelijk, nooit midden in een gevaarlijk moment.
- **Toon:** licht en grappig, zoals de huidige teksten ("Lands everything. Eventually."). Er staat wel echt iets op het spel: de lichten van de stad.

---

## 5. Het doel om naartoe te spelen: de nieuwe voortgang

### 5.1 De kaart van Lumen is het hart van het spel

Het hoofdmenu wordt **het Depot** met daarachter **de kaart**:

- **Het Depot** is de achtergrond van het menu: een station met je renner groot in beeld. De crewleden die je al hebt, hangen er zichtbaar rond (zittend op een bank, skatend of aan het sleutelen). Hoe meer crew, hoe levendiger het Depot. **Je ziet je voortgang zonder een getal te lezen.**
- **De kaart** is een metrolijn-schema van Lumen met acht stations, één per wijk:
  - grijs en donker = nog niet bereikt;
  - knipperend = je bent hier;
  - opgelicht in de wijkkleur = teruggeschreven.
- Elk station heeft een rijtje **klussen**: 4 bezorgingen en 1 Warden-gevecht. Elke klus is een korte, met de hand ontworpen route van 1 tot 2 minuten (600 tot 1.200 m). De techniek bestaat al (`routes.js` en `story.js`).

### 5.2 Sterren

Elke klus heeft drie sterren:

1. **★ Bezorgd:** de klus gehaald.
2. **★ Doel:** een wijkspecifiek doel, zoals "3 wall-runs", "geen enkele struikeling" of "alle Pulse-noten perfect".
3. **★ Meester:** een pittig doel, voor wie het onderste uit de kan wil halen.

Wat de sterren doen:

- Het Warden-gevecht van een wijk gaat open bij **8 van de 12 sterren** van die wijk.
- Een Warden verslaan schrijft de wijk terug: het crewlid sluit zich aan en het volgende station gaat open.
- Je kunt dus doorspelen zonder alles perfect te doen. Wie alles perfect wil, heeft een volgend doel.

### 5.3 De stad groeit mee

Dit is het belangrijkste verschil met nu: **de eindeloze run gaat alleen door wijken die je al hebt teruggeschreven.**

- Na Akte 1 rent de eindeloze run door 3 wijken, na Akte 2 door 7, na de Foundry door alle 8.
- Nieuwe wijken voelen weer nieuw, met hun eigen muziek, gimmick en Warden. Zo blijven ze een beloning.
- De Glitch-deur in de eindeloze run verschijnt pas na Akte 3.

### 5.4 Eén rang, één munt

| Nu | Straks |
|---|---|
| Missie-level, Rail Pass-tiers, ladders, medailles, XP | **Courier Rank** (1–50): één balk die vol loopt van *alles* wat je doet |
| Munten, NEON-woorden, Neon Stars, stickers, bits | **Munten** (voor upgrades en uiterlijk) + **Sterren** (voor de kaart) |

**Courier Rank:**

- Je krijgt XP voor afstand, bezorgde pakketjes, sterren, opdrachten en de dagroute.
- Elke rang geeft iets zichtbaars:
  - **+1 multiplier** (dat vervangt het huidige missie-level);
  - een outfit, een bordontwerp of een upgrade-korting;
  - op ronde rangen een emote of trail.
- Na elke run toont het resultaatscherm **één balk**: *"Rank 12 · 72% → nog 1 run"*.

**Opdrachten** (de huidige missies, versimpeld):

- Altijd 3 tegelijk, en ze voeden de rang.
- Ze zijn gekoppeld aan waar je bent in het verhaal, bijvoorbeeld *"Grind 200 m in Old Town"*.

### 5.5 Vandaag

Eén kaart in het menu voor alles wat dagelijks is:

- **Dagroute:** de huidige Daily Run, voor iedereen dezelfde baan.
- **3 dagtaken.**
- **Streak-teller.**
- In het weekend krijgt de dagroute de **regel-twist** van de huidige Weekly.

Dat zijn nu drie losse knoppen. Straks is het er één.

### 5.6 Na het verhaal (endgame)

- **Free Run:** de hele lijn met de volledige crew, en tag-team als vaste functie.
- **Night Shift:** elke klus in een moeilijke versie (de huidige "Hard"-routes) met een eigen gouden ster.
- **Glitch Depths:** zo diep en zo hoog mogelijk door de lagen, met een record per laag.
- **Course Maker:** blijft, onder de kaart bij "Eigen routes".
- **Crew-meesterschap:** per renner 5 niveaus via hun signature-vaardigheid. Dat levert een gouden outfit op.

### 5.7 Het eerste kwartier, zoals een nieuwe speler het beleeft

1. **Openingsscène (strip):** het pakketje landt op Zips bureau. Het zoemt.
2. **Klus 1-1 "First Drop":** de tutorial *is* de eerste bezorging. Je leert wisselen, springen, rollen en de locker vinden. Geen apart oefenscherm meer.
3. **Terug in het Depot:** de kaart klapt open en Downtown licht een beetje op. *"Nog 3 klussen tot de Warden."*
4. **Klus 1-2:** je leert de Hover Deck. Klus 1-3: power-ups.
5. **Na ongeveer 10 minuten:** het eerste Warden-gevecht. Na de winst opent Old Town en ontmoet je Kiko.
6. **Daarna** gaan, één voor één en met een reden, de eindeloze run, Vandaag en de winkel open. Het huidige "AFTER 2 RUNS"-slotje verdwijnt.

---

## 6. Opruimen: wat blijft, wat samengaat, wat weggaat

Uitgangspunt: **je bestaande voortgang gaat nooit verloren.** De save wordt omgezet (versie 2 van de save). Alles wat je hebt verdiend, houd je of wordt omgerekend.

| Systeem nu | Besluit | Wat er met je voortgang gebeurt |
|---|---|---|
| Story (8 × 3 hoofdstukken) | **Wordt de campagne** (8 wijken × 5 klussen) | Gehaalde hoofdstukken tellen als sterren in die wijk |
| Routes (35 + Hard) | **Samengevoegd in de klussen**; de Hard-versies worden Night Shift | Behaalde balken worden sterren |
| Missies + level | **Opdrachten + Courier Rank** | Je level wordt je startrang |
| Rail Pass + bonus | **Opgaan in Courier Rank** (seizoenssets worden rangbeloningen) | Alles wat je hebt blijft van jou; XP telt mee voor de rang |
| Trofeeën, ladders, wijkmedailles | **Eén "Logboek"** met tabbladen | Behouden; geclaimde beloningen blijven |
| Stickeralbum | **Wordt verzamelobject in de klussen**: 3 verstopte stickers per wijk | Bestaande stickers blijven in het album |
| NEON-woorden | **Weg** (letters uit de HUD) | Uitbetaald in munten bij de omzetting |
| Daily Run + dagtaken + Weekly + streak | **Eén kaart: Vandaag** | Streak blijft |
| Renners kopen met munten | **Crewleden via het verhaal** | Wie je al had, blijft van jou. Hun wijk springt niet open, maar ze spelen wel mee in Free Run. |
| 7 power-ups | **5:** Magneet, Jetpack, Springveren, Schild, Mystery Box. *Score x2* gaat op in rush pads en *Turbo* en *Slow-Mo* worden signature-vaardigheden (van Byte en Mika). | Upgrades daarvan worden in munten teruggegeven |
| 3 items (Hover, Head Start, Booster) | **Hover Deck + Head Start** blijven, de Booster gaat weg | De Booster-voorraad wordt omgezet in munten |
| Bordkrachten + bordeditor | **Borden worden puur uiterlijk** (de editor blijft). De Hover-tijd komt van een upgrade, niet van het bord. | Borden blijven van jou |
| Tag-team | **Blijft**, alleen in Free Run en in klussen waar de crew helpt | – |
| Practice Yard | **Opgenomen in de klussen** (eerste klus per wijk = oefenen van de gimmick) | – |
| Glitch-deur in de eindeloze run | **Pas na Akte 3** | Wie de Glitch al ontdekt heeft, houdt de Glitch-modus |
| Fotomodus, highlights, deelkaart | **Blijven** (pauzemenu en resultaat) | – |
| Snapverzoeken | **Worden een type dagtaak** | – |
| Ghost-runs | **Blijven** in Vandaag en Night Shift | – |

Wat dit oplevert:

- Het hoofdmenu gaat van **12 tegels naar 4 knoppen**: **RUN** (groot), **KAART**, **CREW** en **WINKEL**, plus een kaartje **Vandaag** en een icoon voor Logboek en Instellingen.
- De HUD gaat van ongeveer **9 elementen naar 4 vaste elementen**: score, munten, pauze en de vaardigheid. Daarnaast is er één contextvak dat per moment wisselt: wijk, pakketje of Warden.

---

## 7. Gameplay: van losse dingen naar een run met ritme

### 7.1 Elke run heeft een vorm

Nu gebeurt alles willekeurig door elkaar. Straks heeft elke wijk een herkenbaar **ritme van ongeveer 900 m**:

| Fase | Wat er gebeurt | Gevoel |
|---|---|---|
| **Aankomst** (0–150 m) | Overgang door een tunnel of een gimmick-entree, wijkbanner en wijknummer | Ademhalen, nieuwe plek |
| **Opbouw** (150–500 m) | Normale patronen, het pakketje verschijnt, de wijkgimmick komt voor het eerst | Ritme vinden |
| **Piek** (500–800 m) | Een Pulse-sectie op de muziek, of (eens per twee wijken) de Warden | Spanning, show |
| **Bezorging** (800–900 m) | De locker in een baan, bezorgbonus, een radiobericht van de crew | Beloning |

- De muziek volgt deze opbouw. De DJ-mixer met `hold`, `drop` en `slam` in `tracks.js` kan dat al: de drop van het nummer valt op de Piek.
- **Pakketjes worden de kern van de eindeloze run.** Je draagt er altijd één. Bezorg je het in de volgende wijk, dan krijg je een kettingbonus. Laat je het vallen, dan kun je het terugpakken; dat systeem bestaat al.

### 7.2 Minder, maar beter

- **Eén ding tegelijk.**
  - Nooit een Warden, een Pulse-sectie en een drone-keten tegelijk.
  - Een "regisseur" in `world.js` plant de grote momenten en houdt er ruimte tussen.
- **Een eerlijke moeilijkheidscurve.**
  - De snelheid groeit per wijk in plaats van per afstand.
  - Na een Piek volgt altijd een rustiger stuk.
  - Assist blijft bestaan.
- **Signature-vaardigheden worden belangrijk.**
  - Elk crewlid heeft één duidelijke kracht, bijvoorbeeld Zip: Express, Byte: Turbo, Mika: Slow-Mo.
  - Ze laden op door goed te spelen (close calls, perfecte Pulse-noten).
  - Wisselen van crewlid via tag-team wordt een tactische keuze in Free Run.
- **Power-ups zijn zeldzamer en voelen sterker.** Vijf soorten, elk met een eigen geluid, kleur en camera-effect.

### 7.3 Wijken met een eigen karakter

Elke wijk krijgt drie herkenbare dingen:

1. **Eén gimmick** die alleen daar voorkomt (bestaat grotendeels).
2. **Eén Warden-truc** (voor 4 wijken nog te maken).
3. **Eén eigen object om te verzamelen of te gebruiken** dat bij het verhaal past:
   - Old Town: graffiti-tags van Kiko's crew;
   - Harbor: kaartstukken voor Juno;
   - Neon Market: boxen die Rex laat knallen;
   - Rooftop Line: vlaggen op de daken voor Nova;
   - Frost Line: ijskristallen;
   - Sunset Boardwalk: de vos die je een geheime route wijst;
   - The Foundry: onderdelen voor Byte;
   - Downtown: HALO-scanners die je saboteert.

### 7.4 De Warden als echte climax

- **Aankondiging:** de Warden komt alleen aan het einde van een wijkklus, of in de Piek van een wijk in de eindeloze run. Hij wordt aangekondigd met een radiobericht, een sirene en een muziekwissel.
- **Gevecht in fases:** 8 aanvallen in 2 fases. Na fase 1 maakt hij een eigen beweging die bij de wijk hoort.
- **Afloop:**
  - In het verhaal krijgt elke overwinning een korte stripscène.
  - In de eindeloze run vliegt hij beschadigd weg en komt hij later in de run sterker terug.

### 7.5 Nieuwe ideeën die erbij passen (later, zie de planning)

- **Invliegende obstakels uitbreiden.** Een kraan zet een stilstaande trein neer, en drones laten afzettingen zakken. Je vond de invliegende container erg leuk, dus dit wordt een vast HALO-element: *HALO bouwt de stad om terwijl je rent.*
- **Crew-assists in klussen.** Een crewlid verschijnt op een vast moment en helpt. Kiko legt een grind-rail, Nova roept een route over de daken en Juno wijst de snelle wissel aan.
- **Avondklok-runs (Akte 2).** Een wijk op zwart, met alleen jouw zaklamp, neon en de scanners van de drones.
- **Lichten aan na de bezorging.** Als je de locker raakt, gaan de lichten van de wijk om je heen aan: gevels, borden en straatlampen floepen op. Dat is het visuele "beloningsmoment" van het spel.

---

## 8. Uiterlijk: één stijl, en de renners als helden

### 8.1 Stijl: "Neon in de avond"

Eén zin voor alle beslissingen: **gestileerd, warm en gloeiend: een stripstad in de avond, waar neon de held is.**

- **Geen grijze middag meer.** De dag-nachtcyclus wordt een vaste sfeer per wijk die tijdens een run langzaam van avond naar nacht gaat:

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

- **Licht en kleur** (de goedkoopste grote winst, daarom als eerste):
  - Mist in de kleur van de horizon, minder dik, en vooral laag bij de grond (hoogtemist) in plaats van overal.
  - Kleurcorrectie per wijk (een LUT): meer contrast, diepe schaduwen en verzadigde accenten.
  - Tone mapping opnieuw afstellen zodat neon echt gloeit (bloom alleen op wat licht geeft).
  - Natte reflecties op de grond in Neon Market en Downtown. Een eerste versie bestaat al (`_reflOn`).
  - Een rand-licht (rim light) op de renner in de wijkkleur. Dat bestaat al en wordt sterker.
- **Eén materiaalfamilie voor de stad.** Na de lichtpass beoordelen we de gevels opnieuw. Foto-achtige texturen die er nog uitspringen, worden in de geschilderde stijl overgeschilderd. Liever minder details met een duidelijke vorm dan veel ruis.
- **Leesbaarheid.**
  - Gevaar is altijd warm (rood of oranje) en met een helder silhouet.
  - Munten en beloningen zijn altijd goud of cyaan.
  - De achtergrond is rustiger en donkerder dan de baan.

### 8.2 De renners: van plastic poppetjes naar echte personages

Het doel is personages die je herkent aan hun silhouet, die *voelen* als iemand, en die passen in de stad. Het huidige probleem is niet te weinig detail: ze hebben 900.000 driehoeken. Het probleem zit in **ontwerp, verhoudingen, materialen en belichting**.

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
- **Kleuren:** per renner 3 hoofdkleuren + 1 gloeikleur, afgestemd op het kleurenwiel van de wijken.

**Stap 2. Materialen en shader.**

- Een eigen gestileerde shader:
  - zachte overgangen in 2 of 3 lichtstappen;
  - warme huid met een rode zweem in de schaduw (nep-subsurface);
  - stof mat met plooien, rubber en plastic met een kleine glans, en gloeiende accenten die echt licht geven;
  - een dunne, gelijkmatige inktlijn.
- Ambient occlusion ingebakken (oksels, kraag, tussen de vingers), zodat de figuur niet "plat" is.

**Stap 3. Opnieuw beeldhouwen met de bestaande `tools/sculpt`-pijplijn**, maar met betere vormen:

- **Haar:** losse lokken met richting en volume in plaats van kegels, met wat beweging in het lopen (via de bestaande `spring.js`).
- **Gezicht:** eenvoudiger en expressiever.
  - Duidelijke vormen voor wenkbrauwen, ogen en mond, zodat de uitdrukking ook op afstand leesbaar is. Gezichtsuitdrukkingen als scherpe vormen (decals) in plaats van geometrie, zodat ze altijd strak zijn.
  - Het systeem dat al bestaat (knipperen, kijken naar gevaar, schrikken, grijnzen) blijft en wordt beter zichtbaar.
- **Kleding:** echte kledingvormen met lagen (jas over shirt, open rits), naden en plooien op logische plekken.
- **Handen en schoenen:** iets groter en gestileerder, zodat ze in beweging goed leesbaar zijn.
- **Accessoires die bewegen:** tas, sjaal, paardenstaart, vossenstaarten en capuchon-oren, via veren (spring bones).

**Stap 4. Animatie.**

- **Rennen:** een nieuwe looprit met meer gewicht: het lijf leunt naar voren, de armen pompen en het hoofd stuitert iets.
- **Bewegingen:** anticipatie en landing bij springen, rollen en wisselen.
- **Per crewlid:** een eigen loopje (Kiko loom, Nova licht en snel, Rex stoer, Byte mechanisch).

**Stap 5. In beeld brengen.**

- **Menu:** de renner staat als held groot in beeld (ongeveer 55% van de schermhoogte), zonder knop over het lijf.
- **In de run:** de camera iets lager en dichterbij, zodat de renner ongeveer 20–25% van de schermhoogte inneemt. Op treindaken en skyways schuift de camera mee omhoog, zodat hij nooit meer buiten beeld valt.
- **Contactschaduw:** een zachte, donkere schaduw onder de voeten, zodat hij op de grond *staat*.

**Werkwijze.** Eerst **alleen Zip**. Daarna zetten we oud en nieuw naast elkaar in het menu, in de run, dichtbij en ver weg. Pas als jij zegt "dit is beter", doen we de andere zeven.

**Over het aantal driehoeken** (zie de werkafspraak "nooit vereenvoudigen ten koste van kwaliteit"):

- We beeldhouwen op dezelfde hoge resolutie als nu, of hoger.
- Alleen als jij het *ziet* en goedkeurt, mogen we dat detail inbakken in een normal map op een lichter model (bijvoorbeeld 40.000–60.000 driehoeken). Op een telefoon ziet dat er hetzelfde of beter uit.
- Dat levert op:
  - een APK van ongeveer 50 MB in plaats van 137 MB;
  - veel snellere laadtijden;
  - meer rekenkracht over voor licht en effecten.
- Lever het in een vergelijking ook maar iets in aan uiterlijk, dan blijft het zware model. **Jij beslist.**

### 8.3 Interface: rustig, één familie

- **Eén UI-kit.**
  - Afgeronde panelen met een donker glas-effect.
  - Eén lettertype-familie, drie maten koppen en één accentkleur per scherm (de kleur van de huidige wijk).
  - Iconen in één lijnstijl.
- **HUD in de run** (maximaal 4 vaste elementen + 1 contextvak):
  - linksboven: de score;
  - rechtsboven: munten en pauze;
  - rechtsonder: de vaardigheid, met een ring die volloopt;
  - linksonder: de Hover Deck;
  - bovenin het midden: één contextvak. Dat toont de wijk, het pakketje en de afstand tot de locker, de Warden-balk of een radiobericht. Altijd maar één tegelijk.
  - **Meldingen** zoals een close call, een power-up of een medaille komen in één rij onder het contextvak, nooit midden in beeld en hooguit één tegelijk.
- **Menu (het Depot):** zie 6. Panelen schuiven over het Depot heen en de camera beweegt mee, zodat het voelt als één ruimte in plaats van losse schermen.
- **Resultaatscherm:** in deze volgorde:
  1. de score (groot);
  2. de rangbalk die volloopt;
  3. het volgende doel ("Nog 2 sterren tot de Warden van Old Town");
  4. de knoppen *Opnieuw* en *Naar de kaart*;
  5. de details klapbaar daaronder.

### 8.4 "Juice": het gevoel van elke actie

- Elke actie krijgt een duidelijk geluid, een klein camera-effect en een korte trilling, afgestemd op elkaar en nooit te veel.
- **De drie grote momenten** krijgen een echte show (slow-motion van een halve seconde, een lichtgolf en een muziekaccent):
  - een pakketje bezorgen;
  - een Warden verslaan;
  - een wijk die oplicht.
- Overgangen tussen menu en run zijn vloeiend: de camera vliegt van het Depot de baan op, zonder zwart scherm.

---

## 9. Soepelheid en techniek

Een mooie ervaring is ook een *soepele* ervaring. Doelen:

| Wat | Doel | Nu (te meten) |
|---|---|---|
| Framerate in de run | Stabiel 60 fps op jouw telefoon, zonder haperingen bij wijkwissels | Meten met de in-game fps-teller en een frame-tijdlog |
| Koude start tot menu | Onder 6 seconden | Meten |
| Menu → run | Onder 1 seconde, zonder zwart scherm | Meten |
| APK-grootte | Onder 80 MB (na goedkeuring van de renner-aanpak, zie 8.2) | 137 MB |
| Muziek | Nooit uitval (de huidige "Music check" blijft) | 1 sessie zonder uitval gemeld |

Wat we daarvoor doen:

- **Frame-tijdlog** in de debugmodus: de langste frames per run, met de oorzaak (laden, shader compileren, GC).
- **Voorladen tijdens tunnels.** De volgende wijk wordt in stukjes opgebouwd terwijl je door de tunnel rent, en shaders worden vooraf gecompileerd.
- **Code opsplitsen.**
  - `game.js` (ongeveer 4.000 regels) en `ui.js` (ongeveer 2.150 regels) worden kleinere modules: run, speler, power-ups, regisseur, HUD, menu, kaart en resultaat.
  - Dat maakt elke volgende stap sneller en veiliger.
- **Opruimen.** Uitgeschakelde systemen gaan echt uit de code, niet alleen uit het menu.
- **Save-omzetting met tests:** een testscript draait de omzetting van een volle oude save (alle systemen gebruikt) en controleert dat er niets verloren gaat.

---

## 10. Geluid en muziek

- De muziek blijft het paradepaardje. Eisen:
  - **nooit uitval** (dat werk loopt door);
  - **elke wijk een eigen nummer** (bestaat);
  - **de Piek van een wijk valt op de drop** (nieuw, met de bestaande mixer).
- **Nieuw:**
  - korte muzikale "stingers" bij strippanelen, een bezorging, de Warden en een wijk die oplicht;
  - het Depot krijgt een eigen rustig nummer.
- **Radioberichten** van de crew krijgen een kort "radiopiepje" en een bliepje per crewlid, maar geen stem.

---

## 11. De planning

Elke fase wordt opgeleverd als een of meer versies met een APK, volgens de vaste releaseroutine. Elke fase heeft een duidelijke **"Klaar als"**. Pas dan gaan we door.

### Fase 0: Fundament (3.64–3.66) · ongeveer 1–2 sessies

*Doel: veilig kunnen verbouwen.*

- Nulmeting op jouw telefoon: fps, laadtijd en Music check. Jij stuurt een screenshot uit Instellingen.
- Een frame-tijdlog in de debugmodus.
- `game.js` en `ui.js` opgesplitst in modules, zonder dat er aan het spel iets verandert.
- Een omzettingsscript voor save versie 2, met een test op een volle oude save.
- Een **feature-schakelbord** in de code, zodat oude systemen stap voor stap uit kunnen.

**Klaar als:** het spel identiek speelt, alle bestaande tests groen zijn en de save-test slaagt.

### Fase 1: De nieuwe look, deel 1: licht en kleur (3.70) · ongeveer 1–2 sessies

*Doel: in één keer een veel mooier spel, zonder dat er iets aan het spel verandert.* Dit doen we eerst omdat het de grootste zichtbare winst geeft voor het minste werk.

- Een vaste sfeer per wijk (tabel in 8.1) in plaats van de grijze dag.
- Hoogtemist, een LUT per wijk, tone mapping en bloom opnieuw afgesteld.
- Een sterker rim light op de renner, plus een contactschaduw.
- Camera: renner groter in beeld, en meeschuiven op daken en skyways.

**Klaar als:** screenshots naast de nulmeting in `docs/plan/` duidelijk mooier zijn (jouw oordeel) en de fps niet lager is.

### Fase 2: Opruimen en de nieuwe lus (4.0) · ongeveer 3–4 sessies

*Doel: van zooitje naar één spel.*

- **Menu → het Depot:** 4 knoppen, het Vandaag-kaartje, de renner groot in beeld.
- **Courier Rank** vervangt missie-level, Rail Pass en ladders. Alles wordt ingeleverd in één XP-balk.
- **Het Logboek** (trofeeën, medailles, stickers) in één scherm.
- **Vandaag** (daily, weekly, dagtaken, streak) in één kaartje.
- **Systemen eruit of samengevoegd** volgens de tabel in 6, met de save-omzetting.
- **Nieuwe HUD:** 4 vaste elementen + 1 contextvak, en één meldingsrij.
- **Nieuw resultaatscherm** met de rangbalk en het volgende doel.

**Klaar als:** een nieuwe speler binnen 10 seconden snapt wat hij moet doen, en een bestaande save zonder verlies overkomt.

### Fase 3: De kaart en Akte 1 (4.1) · ongeveer 3–4 sessies

*Doel: het verhaal en het doel om naartoe te spelen staan er.*

- **De kaart van Lumen** met 8 stations; de eerste 3 zijn speelbaar.
- **Akte 1:** 3 wijken × (4 klussen + Warden) = 15 klussen, met sterren.
- **Een stripscène-systeem** en de scènes voor Akte 1 (openingsscène, Kiko, Juno, het einde van de akte).
- **De tutorial wordt klus 1-1.**
- **Kiko en Juno als crew via het verhaal.**
- **De eindeloze run** alleen door teruggeschreven wijken.
- **Het lichten-aan-moment** bij een bezorging en bij een wijk die oplicht.
- **Radioberichten** in de run.

**Klaar als:** je Akte 1 van begin tot eind kunt spelen en na elke sessie weet wat de volgende stap is.

### Fase 4: De nieuwe renners (4.2–4.3) · ongeveer 4–6 sessies

*Doel: de crew wordt het mooiste van het spel.*

- **Stijlgids en ontwerpschetsen** van alle 8. Jij keurt ze goed vóór er gebouwd wordt.
- **Zip als prototype:** nieuwe verhoudingen, haar, gezicht, kleding, shader en looprit.
- **Een vergelijking oud en nieuw.** Jij beslist over de verdere aanpak, en ook over de vraag van de driehoeken (zie 8.2).
- **De andere 7 renners**, elk met een eigen loopje en bewegende accessoires.
- **Het Depot** met de crew die rondhangt.

**Klaar als:** jij vindt dat de renners er niet meer "buiten de boot" vallen, maar het hoogtepunt zijn.

### Fase 5: Gameplay-verdieping en Akte 2 (4.4–4.5) · ongeveer 4–5 sessies

- **De regisseur in `world.js`:** het wijkritme (aankomst, opbouw, piek, bezorging), en nooit twee grote momenten tegelijk.
- **Muziek-drop op de Piek.**
- **Pakketje-ketting in de eindeloze run.**
- **De Warden** in 2 fases, met de ontbrekende varianten (Old Town, Rooftop, Boardwalk).
- **Wijkobjecten** (graffiti, kaartstukken enzovoort) en **crew-assists**.
- **Akte 2:** 4 wijken, avondklok-runs, Rex, Nova, Mika en Pip, met scènes.
- **Meer invliegende obstakels** (de trein van de kraan, de afzettingen van drones).

**Klaar als:** een run een herkenbare spanningsboog heeft en Akte 2 van begin tot eind speelbaar is.

### Fase 6: Akte 3, de finale en de endgame (4.6–4.7) · ongeveer 3–4 sessies

- **De Foundry en Byte.** Daarna de verhaalversie van de Glitch (Layer −1 tot −5) en de Kern.
- **Het eindgevecht** en de onthulling van de Warden.
- **De epiloog:** Lumen bij zonsopgang.
- **Het tweede deel van de nieuwe look:** gevels en texturen die nog uit de toon vallen, worden overgeschilderd.
- **Endgame:** Free Run, Night Shift (gouden sterren), Glitch Depths en crew-meesterschap.

**Klaar als:** het verhaal een einde heeft waar je trots op bent, en er daarna nog genoeg te doen is.

### Fase 7: Polijsten (4.8+)

- **Een volledige speeltest** van nieuw spel tot epiloog, met een lijst van alles wat schuurt.
- **Toegankelijkheid opnieuw nagelopen:** kleurenblind, grote HUD, linkshandig en assist.
- **Een Nederlandse vertaling** van alle verhaalteksten (het spel heeft al deels Nederlands).
- **Store-materiaal:** nieuwe screenshots en een feature graphic in de nieuwe stijl.

### Overzicht

```
Fase 0  Fundament                ███░░░░░░░░░░░░░░░░░░░░░░░░░░
Fase 1  Licht & kleur            ░░░███░░░░░░░░░░░░░░░░░░░░░░░
Fase 2  Opruimen + nieuwe lus    ░░░░░░██████░░░░░░░░░░░░░░░░░
Fase 3  Kaart + Akte 1           ░░░░░░░░░░░░██████░░░░░░░░░░░
Fase 4  Nieuwe renners           ░░░░░░░░░░░░░░░░░░████████░░░
Fase 5  Gameplay + Akte 2        ░░░░░░░░░░░░░░░░░░░░░░███████
Fase 6  Akte 3 + endgame         (daarna)
Fase 7  Polijsten                (daarna)
```

Fase 4 (renners) kan ook parallel aan Fase 3 lopen: het ontwerp en het prototype van Zip kunnen al tijdens het bouwen van de kaart.

---

## 12. Beslispunten voor jou

Dit zijn de keuzes waar ik jouw "ja" of "nee" voor nodig heb. Ze zijn ook later nog te maken, vóór de fase waar ze bij horen.

1. **Mag de opruimlijst in hoofdstuk 6 door?** Vooral: renners via het verhaal in plaats van kopen, de Rail Pass opgaan in Courier Rank, en de NEON-woorden en de Booster weg.
2. **Het verhaal: is *Last Mile* (koeriers tegen het dronebedrijf HALO, met het pakketje met de Eerste Kaart) de goede richting?** Of wil je een andere toon of een ander idee?
3. **De eindeloze run alleen door ontgrendelde wijken.** Dat is het sterkste "doorspeeldoel", maar het betekent dat een nieuwe speler eerst minder van de stad ziet. Akkoord?
4. **De renners:** eerst Zip als prototype, en alleen doorgaan na jouw vergelijking. Daarbij de vraag of we na een zij-aan-zij-vergelijking een lichter model met ingebakken detail mogen gebruiken (8.2). Alleen als het minstens even mooi is.
5. **De volgorde:** licht en kleur eerst (snel resultaat) en daarna het opruimen? Of liever eerst het opruimen en de kaart?

---

## 13. Wat we bewust níet doen

- **Geen online functies, accounts of betalingen.** Het spel blijft volledig offline en eerlijk: alles wordt verdiend.
- **Geen namen, personages, stijl of muziek uit bestaande spellen.** Alles blijft origineel.
- **Geen nieuwe systemen toevoegen zonder dat er een oud systeem in opgaat of verdwijnt**, tenzij het de verhaallijn of de run zelf beter maakt. Dat is de les van 3.0–3.63.
- **Geen modellen versimpelen ten koste van het uiterlijk.**

# Doorlichting reisgids.html (voorbereiding nieuwe sessie)

Doel: de hele app regel voor regel nalopen op fouten, risico's en zwakke plekken. **Eerst alles aan de gebruiker voorleggen, pas na akkoord corrigeren** (afspraak met de gebruiker).

## Al gedaan (niet opnieuw doen)
- Telefoonlayout (compacte kop, scrolbare tabs, grotere aanraakvlakken) en terug-knop (`hashchange`) zijn klaar.
- ?-knopjes met uitleg (`UITLEG` + `vraagtekens()`), 15+, niet in reisboek/print.
- `npm test`: 217 geslaagd. Geen console-fouten. Geen zijwaartse scroll op 375 px. Vergrendeling van stappen werkt, ook via een rechtstreeks adres.

## Aanpak (in delen, anders wordt de sessie te groot: bestand is ~2.150 regels / 260 KB)
Lees per keer één deel met Read (offset/limit), noteer bevindingen in een lijst, ga door. Deel per regelbereik (controleer met `grep -n "^/\* =====" reisgids.html`):
1. Hulpfuncties 168–507 (datum/tijd, getallen, `num`, afronden, tijdzones, escapen).
2. Opslag en gegevensmodel 508–624 (localStorage, back-up/import, migratie van oude gegevens, ontbrekende velden).
3. Berekeningen 625–853 (kosten, afstand/route, hotelbeoordeling, huurperiode, valuta).
4. Veldbouwers + tabbladen 854–1247 (formulieren, vergrendeling, bevestigen/intrekken).
5. Reisboek en bronnen 1248–1421 (afdrukken, PDF, HTML-export met foto's).
6. Berekende blokken en acties 1422–1918 (foto's/IndexedDB/camera/EXIF, weer-, koers- en plaatsopvraag, invoerverwerking).
7. Uitleg, demo, start 1919–einde. Daarna sw.js, manifest, index.html.

## Waar op letten
- **Rekenfouten**: afronding, delen door nul, lege of tekstwaarden als nul meegeteld (regel: onbekend is geen nul), valuta, per-persoon versus totaal, nachten versus dagen, tijdzones en zomertijd.
- **Gegevensverlies**: back-up/import die iets overschrijft, verwijderen/prullenbak, opslag vol (foto's), privévenster, meerdere reizen door elkaar, schema-wijzigingen tussen versies.
- **Vergrendeling**: kan een stap worden omzeild of blijft een stap onbedoeld bevestigd na een wijziging in een eerdere stap?
- **Veiligheid**: `innerHTML` met gebruikersinvoer zonder `esc()`, geïmporteerde JSON, links met `rel=noopener`, privacy (geen gegevens naar derden behalve Open-Meteo en Frankfurter).
- **Foto's**: grote bestanden, geheugen, EXIF-datum ontbreekt, camera geweigerd, iOS Safari-eigenaardigheden.
- **Offline/PWA**: `sw.js` (cache-strategie, versie 'reisgids-v2' ophogen bij wijziging), alleen via https.
- **Toegankelijkheid en telefoon**: labels, focus, contrast in donkere modus, invoerzoom op iOS (lettergrootte ≥ 16 px), `aria-disabled` op vergrendelde tabs.
- **Tekst**: onjuiste of misleidende uitleg bij de ?-knopjes; verzonnen feiten (regel: geen verzonnen prijzen, reviews of waarschuwingen).
- Rapporteer ook wat **niet** getest kon worden (bijv. echte telefoon, iOS, echte Get-Roam/DiscoverCars-pagina's).

## Werkwijze voor Claude
- Gebruiker is leek: kort, gewone woorden, Nederlands, bedragen als 12.500, kritisch op fouten.
- Bevindingen als genummerde lijst met: wat, waar (`reisgids.html:regel`), gevolg voor de gebruiker, voorstel, ernst (hoog/middel/laag). Nog niets wijzigen.
- Wacht op akkoord per punt; corrigeer daarna, voeg waar mogelijk een testcontrole toe in `scripts/test-reisgids.mjs` en draai `CHROMIUM=/opt/pw-browsers/chromium npm test`.
- Meld tussentijds als het door tokenverbruik beter is een nieuwe sessie te starten.

## Startzin voor de nieuwe sessie
> Lees CLAUDE.md, OVERDRACHT.md en docs/doorlichting.md in het project Rondreizen (branch ccr-14986a53-yiai0a). Doe de uitgebreide doorlichting van reisgids.html volgens dat plan, deel voor deel. Leg alle bevindingen eerst aan mij voor, corrigeer pas na mijn akkoord.

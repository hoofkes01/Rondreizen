# Doorlichting reisgids.html: goedgekeurde bevindingen (29-11-2026)

Status: alle punten akkoord. **Uitgevoerd op 29-11-2026, behalve nr. 18 (keuze gebruiker open).** Zie de commits op branch ccr-14986a53-yiai0a. Regelnummers verwijzen naar `reisgids.html` (stand commit 0f3b867).
Aanpak voor de nieuwe sessie: per punt corrigeren, waar mogelijk een testcontrole toevoegen in `scripts/test-reisgids.mjs`, draaien met `CHROMIUM=/opt/pw-browsers/chromium npm test` (nu 217 geslaagd).

## Extra opdracht van de gebruiker
Controleer **altijd opnieuw de actuele cijfers** bij alles wat nog te beïnvloeden is: hotels die nog gratis annuleerbaar zijn (prijs opnieuw vergelijken bij Booking.com, Agoda.com en hotelwebsite voor de annuleerdatum), benzineprijzen, koersen, autohuurprijzen. Gebruik betrouwbare bronnen (overheid/EU, bijv. EU Weekly Oil Bulletin), noteer bron en datum. De app moet dit ook zichtbaar ondersteunen (herinnering en "prijs gezien op"-datum die veroudert).

## Hoog
1. **Dag verwijderen wist foto's definitief** (`A.del`, r.1611; knop r.1113). Getest. Voorstel: vraag noemt dag + aantal foto's/dagboek; foto's eerst naar prullenbak.
2. **Wijziging in stap 1 laat stap 2 en 3 bevestigd** (r.1906 markeert alleen huidige tab). Getest. Ook `maakDagen` (r.1617) ruimt niets op en `verblijvenUitStops` (r.804) laat oude hotels naast nieuwe lege verblijven staan. Voorstel: wijziging in stap n zet alle latere stappen op "opnieuw bevestigen" met uitleg; waarschuwing als dagen/verblijven niet bij reisdata passen.
3. **Back-up mist hotelfoto's** (r.1753); `reisDel` (r.1772) laat ze liggen. Voorstel: meenemen in export, opruimen bij verwijderen.
4. **Geen vangnet bij fouten**: `render()` (r.2093) zonder foutafvang (leeg scherm, geen toegang tot back-up); `refreshCalc` (r.1600) slikt fouten; `laden()` (r.526) start leeg bij kapotte opslag en overschrijft die. Voorstel: foutmelding met knop "ruwe gegevens downloaden"; kopie van oude opslag bewaren vóór overschrijven.

## Middel
5. Twee vensters overschrijven elkaar (r.531). Voorstel: `storage`-melding "elders gewijzigd, herlaad".
6. Galerijfoto's pas aan het eind in dagboek (r.1774, 1812). Voorstel: na elke foto `opslaan()`.
7. Browser kan opslag wissen (r.1771 handmatige knop; geen back-upherinnering). Voorstel: automatisch beschermen aanvragen bij eerste foto; back-upherinnering.
8. Geannuleerde boekingen tellen mee (r.646–684; status 'geannuleerd' ongebruikt).
9. "Werkelijk" telt bedragen van verdwenen posten (r.1234, 1264, 1326; hotel krijgt nieuwe id r.805).
10. Kosten bij voorbereidingstaken tellen niet mee in totaal (r.1098 vs reisboek r.1329). Voorstel: meetellen onder "Overig", hint tegen dubbel tellen met "Reisverzekering".
11. Literprijs 2,45 is verzonnen standaard (r.578, 464, 653–654, hint r.943). Voorstel: leeg tot gecontroleerde prijs met bron + datum (EU Weekly Oil Bulletin, nu opzoeken); duidelijke valutaregel voor luchthavenkosten (altijd euro).
12. Vaste voorkeuren vluchten niet in app (21–25 dagen, max 14 uur, overstap alleen bij € 200 verschil): nieuwe reis start leeg (r.576), `vluchtCheck` (r.1561) controleert niet, geen velden voor vliegtijd en rechtstreekse referentieprijs. Get-Roam heeft "Max Flight Duration" (gecontroleerd 29-11-2026). Voorstel: standaardwaarden voor nieuwe reizen, twee extra velden, controle.
13. Plaats van een dag wijzigen laat coördinaten/tijdzone staan (`hooks` r.1890 alleen voor stops); weer neemt zonder melding eerste treffer (r.1873).
14. Hotelwaarschuwingen (r.847) gebruiken kale prijs i.p.v. alles-inbegrepen (r.732), blijven na bevestigde uitzondering, en "annuleerperiode verlopen" is rood ook bij definitieve boeking en na vertrek. Voorstel: één rekenregel, alleen geel vóór vertrek.
15. Dubbel tellen belasting: uitleg r.2039/2020 zegt "inclusief belastingen" terwijl veld "Toeristenbelasting totaal" erbij wordt opgeteld (r.681, 737). Voorstel: tekst: alleen invullen als niet in de prijs.
16. Service worker (`sw.js` r.10): netwerk eerst zonder time-out; `addAll` faalt stil. Voorstel: na 3 seconden terugvallen op cache; versienaam ophogen.
17. Veel foto's tegelijk (r.1297–1301, 1753): geheugenrisico. Voorstel: miniaturen, back-up in delen.
18. Hotelbeleid: "rumoerig" (docs/hotels.md, belangrijk 60+) ontbreekt in app; document noemt € 135 uitzondering, app/CLAUDE.md € 150. **Keuze van gebruiker nog open** (app aanvullen of document aanpassen).

## Laag
19. Import: geen schema-/versiecontrole, half importeren mogelijk, ongefilterde waarden (r.889, 1147, 1314, 1317), `javascript:`-links niet geweerd. Voorstel: opschonen + beveiligingsregel (CSP) die alleen Open-Meteo en Frankfurter toestaat.
20. Herinnering via meldingen werkt waarschijnlijk niet op Android (r.1849).
21. `okD` accepteert 31 februari (r.485). Getest.
22. `num(' ')` = 0 en "2,45" in tekstvelden wordt leeg (r.173). Getest.
23. `urenFmt` kan "2u60" geven (r.502). Getest.
24. Scores zonder grenzen; negatief > aantal reviews niet gecontroleerd (r.1003–1004).
25. `herprijs` (r.616): link van andere bron; prijs 0 telt als goedkoopste.
26. Landrichtlijnen: IJsland/Noorwegen/Finland/Schotland/Ierland onder "trein en bus goed" (r.180); "links rijden" ontbreekt voor VK/Ierland/Malta/Cyprus (r.187); "amerika" vangt Zuid-Amerika (r.186); intake leest "Lausanne"/"Verenigde Arabische Emiraten" als VS (r.457). Getest.
27. Foto zonder opnamedatum krijgt stil bestandsdatum (r.1806).
28. DiscoverCars-uitleg "28 en 90 dagen" (r.1539); hun pagina zegt op 29-11-2026: claim binnen 90 dagen na inleveren.
29. Klein: kopieerknop meldt altijd succes (r.1621); eten/pauze negeert prijs; verschillende dagboeklabels in twee tabs; dode code (`CALC.hotel`, `hotelkop`, `verblijfTabel`, `nachtenCheck`, `duur`); `window.__rr` testingang (r.2138); icoon 512 "any maskable".

## Niet getest
Echte telefoon (iPhone/Android), meldingen, Safari-opslagwissen, echte DiscoverCars-resultaten, offline met zwak internet, grote aantallen foto's.

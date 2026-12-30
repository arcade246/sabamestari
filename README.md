# Säbämestari

Selaimessa pelattava salibandypeli 90-luvun hengessä. Tarvitset näppäimistön.

## Kaksinpeli kaverin kanssa

1. Kumpikin avaa pelin omalla koneellaan.
2. Toinen valitsee **Kaksinpeli**, **Netin yli** ja **Luo peli** ja kertoo näkyvän viiden merkin koodin kaverille.
3. Kaveri valitsee **Kaksinpeli** ja **Netin yli**, kirjoittaa koodin ja painaa **Liity peliin**.
4. Kun molemmat painavat **Valmis**, ottelu alkaa.

Pelin luojan selain pyörittää ottelua, joten hänen sivunsa pitää olla auki koko pelin ajan. Koodi on voimassa niin kauan kuin peli on auki.
Jos kaverin yhteys katkeaa, hän pääsee takaisin samalla koodilla.

Selaimet löytävät toisensa [PeerJS](https://peerjs.com)-palvelun avulla, ja itse peli kulkee suoraan koneiden välillä.
Siksi koneet näkevät toistensa IP-osoitteet: jaa koodi vain tutulle. Jotkin koulu-, työ- ja mobiiliverkot estävät suoran yhteyden.

## Kehittäminen

```
npm install
npm run dev      # kehityspalvelin
npm test         # testit
npm run build    # valmis sivusto kansioon dist
npm run duel     # kotiverkon kaksinpeli ilman koodia
```

Kun `main`-haara päivittyy GitHubissa, `.github/workflows/pages.yml` testaa pelin ja julkaisee sen GitHub Pagesiin.

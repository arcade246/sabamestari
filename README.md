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

## Äänet

Pelin äänet on leikattu ja sekoitettu [Freesoundin](https://freesound.org) äänityksistä, jotka tekijät ovat julkaisseet vapaaseen käyttöön (CC0). Kitara ja humahdukset on tehty itse. Kiitos äänittäjille!

- Mailat ja pallo: [378362](https://freesound.org/s/378362/), [418559](https://freesound.org/s/418559/), [707784](https://freesound.org/s/707784/), [655873](https://freesound.org/s/655873/), [154778](https://freesound.org/s/154778/), [104373](https://freesound.org/s/104373/)
- Pelaajat: [161996](https://freesound.org/s/161996/), [71224](https://freesound.org/s/71224/), [417994](https://freesound.org/s/417994/), [346694](https://freesound.org/s/346694/)
- Pilli ja torvi: [218318](https://freesound.org/s/218318/), [568995](https://freesound.org/s/568995/), [538422](https://freesound.org/s/538422/), [702099](https://freesound.org/s/702099/)
- Yleisö: [412160](https://freesound.org/s/412160/), [268932](https://freesound.org/s/268932/), [406214](https://freesound.org/s/406214/), [397434](https://freesound.org/s/397434/), [346689](https://freesound.org/s/346689/), [221568](https://freesound.org/s/221568/), [365132](https://freesound.org/s/365132/), [264378](https://freesound.org/s/264378/), [577098](https://freesound.org/s/577098/), [557189](https://freesound.org/s/557189/), [264499](https://freesound.org/s/264499/), [619007](https://freesound.org/s/619007/)

## Kielet

Peli on suomeksi, ruotsiksi, tšekiksi, saksaksi (Sveitsi ja Saksa), ranskaksi ja englanniksi. Kieli valitaan alkunäkymän lipuista tai päävalikon asetuksista, ja uusi pelaaja saa selaimensa kielen. Nimet: Säbämestari, Innebandymästaren, Florbalový mistr, Unihockey-Meister (Sveitsi), Floorball-Meister (Saksa), Champion de floorball ja Floorball Champion.

Tekstit ovat kansiossa `src/lang`, yksi teksti riviä kohden. Suomenkielinen teksti on avain: koodissa kirjoitetaan `tx('Jatka')` ja sanakirjaan lisätään rivi. Saksan saksa tehdään Sveitsin saksasta säännöillä (`src/lang.ts`). Testi kertoo, jos käännös puuttuu.

## Kehittäminen

```
npm install
npm run dev      # kehityspalvelin
npm test         # testit
npm run build    # valmis sivusto kansioon dist
```

Kun `main`-haara päivittyy GitHubissa, `.github/workflows/pages.yml` testaa pelin ja julkaisee sen GitHub Pagesiin.

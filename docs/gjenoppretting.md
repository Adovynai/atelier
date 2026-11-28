# Gjenoppretting – viss noko går gale

Alt innhaldet (dagbok, bilete, perler, prosjekt, oppskrifter) ligg **berre på telefonen**. Nettsida inneheld berre sjølve appen. Tryggleikskopien (ZIP-fila) er difor det einaste som bergar innhaldet viss telefonen blir borte eller nettlesardata blir sletta.

## 1. Ta tryggleikskopi
Innstillingar → **Eksporter tryggleikskopi**. Du får fila `atelier-sikkerhetskopi-ÅÅÅÅ-MM-DD.zip`. Lagre ho ein trygg stad (iCloud Drive / Google Disk / e-post til deg sjølv). Appen minner deg på det når noko er endra og det er meir enn 14 dagar sidan sist.

ZIP-fila kan opnast på ei datamaskin: bileta ligg i mappa `bilder/`, og alt anna i `data.json`.

## 2. Hente fram att på ny telefon (eller etter at data er sletta)
1. Opne adressa til appen og legg henne til på heimeskjermen att.
2. Innstillingar → **Hent fram tryggleikskopi …** → vel ZIP-fila.
3. Appen viser kva fila inneheld. Vel «Lagre ein kopi først» viss det alt ligg noko i appen du vil ta vare på, elles «Gjenopprett utan kopi».
4. Gjenopprettinga skjer i éin operasjon: anten kjem alt inn, eller ingenting blir endra.

Eldre tryggleikskopiar (JSON-filer frå før desember 2026) kan òg hentast fram.

## 3. Viss sjølve appen er borte (nettsida er nede)
Innstillingar → Om appen → **Last ned ein kopi av appen** gjev ein ZIP med alle appfilene. Han kan leggjast ut på kva statisk nettstad som helst med HTTPS (GitHub Pages, Cloudflare Pages, Netlify), utan byggjesteg. **Merk:** ny adresse = ny, tom app. Hent fram tryggleikskopien der.

## 4. Skrive NFC-brikka på nytt
Bruk ein app som «NFC Tools»: Skriv → Legg til post → URL → `https://adovynai.github.io/atelier/?rom=perler` (eller den nye adressa, med `?rom=perler` til slutt). Hald telefonen mot brikka. Sjå `nfc-and-hosting.md` for skilnaden på iPhone og Android.

## 5. Leggje inn ei oppskrift sjølv
Oppskrifter → **+ Ny** → «Skriv inn sjølv». Fyll inn namn, bilete, fargar med omtrent kor mange gram éin blome brukar, og delane (t.d. kronblad × 5, blad × 2, montering) med nøkkeltal og framgangsmåte. Då fungerer arbeidsmodus, teljarar og handleliste som for dei andre oppskriftene.

## 6. Mønster-PDF-ar
PDF-ane som er lagde ved oppskriftene, ligg berre på telefonen. Dei er ikkje med i tryggleikskopien med mindre du kryssar av for «Ta med mønster-PDF-ane» (fila blir då mykje større). Utan dei hugsar appen likevel kva oppskrifter som høyrde til kva fil: opne ei av oppskriftene og vel «Legg til PDF-en att» med same fila, så blir alle kopla på nytt.

## 7. Herbariet
Dagbok → «Herbarium» lagar ei utskriftsvenleg samling (A4). «Lagre som fil» gjev éi HTML-fil med bileta inni, som kan opnast og skrivast ut i kva nettlesar som helst – òg utan appen. Ho er ein ekstra kopi av dagboka, men kan ikkje hentast inn att.

## 8. Oppskriftspakkar
Oppskrifter frå kjøpte mønster kjem som ei JSON-fil («oppskriftspakke») og blir lagde til via Oppskrifter → **+ Ny** → «Legg til oppskrifter frå fil». Kjem det ein ny versjon av pakken, blir berre oppskrifter du **ikkje** har endra sjølv, oppdaterte. Dei eigne notata dine blir aldri rørte.

Oppskriftspakkar frå kjøpte mønster er berre til personleg bruk – ikkje del dei eller legg dei ut på nett.

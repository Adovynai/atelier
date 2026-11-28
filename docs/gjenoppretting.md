# Gjenoppretting – hvis noe går galt

Alt innhold (dagbok, bilder, perler, prosjekter, oppskrifter) ligger **bare på telefonen**. Nettsiden inneholder kun selve appen. Sikkerhetskopien (ZIP-filen) er derfor det eneste som redder innholdet hvis telefonen blir borte eller nettleserdata slettes.

## 1. Ta sikkerhetskopi
Innstillinger → **Eksporter sikkerhetskopi**. Du får filen `atelier-sikkerhetskopi-ÅÅÅÅ-MM-DD.zip`. Lagre den et trygt sted (iCloud Drive / Google Disk / e-post til deg selv). Appen minner deg på det når noe er endret og det er mer enn 14 dager siden sist.

ZIP-filen kan åpnes på en datamaskin: bildene ligger i mappen `bilder/`, og alt annet i `data.json`.

## 2. Gjenopprette på ny telefon (eller etter at data er slettet)
1. Åpne appens adresse og legg den til på hjemskjermen igjen.
2. Innstillinger → **Importer fil …** → velg ZIP-filen.
3. Appen viser hva filen inneholder. Velg «Lagre en kopi først» hvis det allerede ligger noe i appen du vil ta vare på, ellers «Gjenopprett uten kopi».
4. Gjenopprettingen skjer i én operasjon: enten kommer alt inn, eller ingenting endres.

Eldre sikkerhetskopier (JSON-filer fra før desember 2026) kan også importeres.

## 3. Hvis appen selv er borte (nettsiden nede)
Innstillinger → Om appen → **Last ned en kopi av appen** gir en ZIP med alle appfilene. Den kan legges ut på en hvilken som helst statisk nettside med HTTPS (GitHub Pages, Cloudflare Pages, Netlify), uten byggesteg. **Merk:** ny adresse = ny, tom app. Importer sikkerhetskopien der.

## 4. Skrive NFC-brikken på nytt
Bruk en app som «NFC Tools»: Skriv → Legg til post → URL → appens adresse (f.eks. `https://…/`). Hold telefonen mot brikken. Se `nfc-and-hosting.md` for forskjellen på iPhone og Android.

## 5. Legge inn en oppskrift selv
Oppskrifter → **Ny oppskrift**. Fyll inn navn, bilde, farger med omtrent hvor mange gram én blomst bruker, og delene (f.eks. kronblader × 5, blader × 2, montering) med nøkkeltall og fremgangsmåte. Da fungerer arbeidsmodus, tellere og handleliste som for de andre oppskriftene.

## 6. Mønster-PDF-er
PDF-ene som er lagt ved oppskriftene ligger bare på telefonen. De er ikke med i sikkerhetskopien med mindre du krysser av for «Ta med mønster-PDF-ene» (filen blir da mye større). Uten dem husker appen likevel hvilke oppskrifter som hørte til hvilken fil: åpne en av oppskriftene og velg «Legg til PDF-en igjen» med den samme filen, så kobles alle på nytt.

## 7. Herbariet
Dagbok → «Herbarium» lager en utskriftsvennlig samling (A4). «Lagre som fil» gir én HTML-fil med bildene inni, som kan åpnes og skrives ut i hvilken som helst nettleser – også uten appen. Den er en ekstra kopi av dagboken, men kan ikke importeres tilbake.

## 8. Oppskriftspakker
Oppskrifter fra kjøpte mønstre kommer som en JSON-fil («oppskriftspakke») og importeres via Innstillinger → Importer fil. Hvis en ny versjon av pakken kommer, oppdateres bare oppskrifter du **ikke** har endret selv. Dine egne notater berøres aldri.

Oppskriftspakker fra kjøpte mønstre er kun til personlig bruk – ikke del dem eller legg dem ut på nett.

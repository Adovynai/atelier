# Temaskisser

Fem temaforslag for L'atelier de Bia, laget 28.11.2026. **Herbarium** er valgt og brukt i appen.

| Tema | Hjem | Oppskrift |
|---|---|---|
| Herbarium (valgt) | `herbarium-hjem.png` | – |
| Fransk landsted | `fransk-landsted-hjem.png` | `fransk-landsted-oppskrift.png` |
| 70-tall | `70-tall-hjem.png` | `70-tall-oppskrift.png` |
| Ikebana | `ikebana-hjem.png` | – |
| Jugend | `jugend-hjem.png` | – |

- `*.png` – bilder i telefonstørrelse (390 px bred, 2× oppløsning). Enklest å vise frem.
- `*.html` – de samme skissene som nettsider. Åpne dem i en nettleser; skriftene lastes fra Google Fonts, så de trenger nett for å se riktige ut.
- Originalen ligger som redigerbart lerret i Claude: https://claude.ai/artifact/VYypyDDGtHzDxkYpFgRggm

Bildene i skissene er tegnede plassholdere for hennes egne bilder.

## Hvis hun vil ha et annet tema senere
Appens utseende ligger i `app/css/style.css` (farger og skrifter øverst som variabler) og i noen få elementer i `app/js/views/home.js` og `journal.js` (plansjeetiketter, fotohjørner, katalogskuffen, linjalen). Et nytt tema betyr ny `style.css`, skrifter i `app/fonts/` og justering av de elementene.

# v0.3 peržiūra

Peržiūrėta užfiksuota `V0.2-Blockchain` versija (`061d110`); jos šaka nekeista,
visi pakeitimai – nauji įrašai `V0.3-Blockchain` šakoje. DI pagalba naudota visose
versijose; v0.3 peržiūrai – Claude Code (Claude Opus 5.5).

| Užklausos santrauka | Pateikta medžiaga |
|---|---|
| Peržiūrėti sutarties teises, lėšų apskaitą, terminus ir trūkstamas nesėkmės eigas | Užduoties formuluotė, `TrustEscrow.sol`, `docs/rules.md` |
| Rasti netikrintus kraštutinius atvejus ir gavėjo elgsenos rizikas | `test/`, pagalbinės funkcijos |
| Įvertinti saugyklos išdėstymą ir gas sąnaudas nekeičiant ABI | Sutartis, `scripts/gas.js`, v0.2 matavimai |
| Patikrinti diegimo ir palyginimo įrankius | `scripts/` |

## 1. Priimti pasiūlymai

| Sritis | Pasiūlymas | Kodėl | Patikra |
|---|---|---|---|
| Sutarties logika | `refundClient`: vykdytojas gali grąžinti visą įmoką bet kurioje nebaigtoje būsenoje | v0.2 priimto darbo įmoka grįždavo tik po darbo termino (iki 365 d.), net jei vykdytojas sutinka nutraukti | 10 testų: v0.2 – 0/10, v0.3 – 10/10 |
| Kodo struktūra / gas | `StoredJob` supakuotas: 6 lizdai vietoj 11 (5 fiksuoti + pavadinimas), `createJob` užpildo 4 vietoj 7; `getJob` grąžina tą patį `Job` | Mažiau naujų saugyklos įrašų kiekviename darbe; ABI skaitymo funkcijoms nepasikeičia | `createJob` −29 %, `acceptJob` −37 %, `submitWork` −32 %; 3 ribų testai |
| Testai | Gavėjo atsisakymas, pakartotinis `withdraw`, atgaliniai kvietimai, priverstinis ETH | v0.2 netikrino sutartinių gavėjų | 9 testai, praeina abiem versijoms |
| Diegimo įrankiai | Tikrinti `sourceHash` | v0.2 priimdavo pakeistą šaltinio maišą | Regresijos testas: v0.2 nepraeina, v0.3 praeina |

Abiejų sutarties pakeitimų testai įrašyti **prieš** pakeitimą (`Test early refunds
by the freelancer`, `Test packed amount and deadline limits`) ir nepraėjo su v0.2 kodu.

## 2. Atmesti pasiūlymai

| Pasiūlymas | Kodėl atmestas |
|---|---|
| Neleisti vykdytojui pradėti ginčo, nes neatsakius arbitrui jis gauna pusę | Taisyklė simetriška: ginčą gali pradėti ir užsakovas, arbitrą pasirenka užsakovas, o vykdytojas sutinka priimdamas darbą. Pakeitimas palankus tik vienai šaliai |
| Atskiri įvykiai `approveWork` ir `claimAfterDeadline` keliams | Kelią nusako transakcijos siuntėjas ir funkcija; papildomi įvykiai keistų DApp naudojamą ABI be naujos informacijos |
| Dalyvio darbų indeksas sutartyje | Kiekvienas `createJob` brangtų trimis masyvo įrašais; DApp gali filtruoti `getJobs` puslapius |
| `withdrawTo(address)` ETH atmetantiems gavėjams | Retas atvejis, kreditas neprarandamas; naujas lėšų nukreipimo kelias padidintų tikrinamą paviršių |

## 3. Išvada

v0.3 su tuo pačiu 121 testų rinkiniu praeina 121/121, v0.2 – 109/121; visi
skirtumai paaiškinti [palyginime](validation.md). Visi v0.2 testai praeina abiem
versijoms – taisyklės nepasikeitė. Naujas apribojimas: įmoka iki `2^96 − 1` wei.
Pablogėjimų nenustatyta. Sprendimus ir kodą peržiūrėjo ir patvirtino autorius.

## 4. Pateikimo pataisos

Po v0.3 sujungimo į `main` (`7c960e0`) atlikta paskutinė pirmo studento dalies
peržiūra. DI pagalba – Claude Code (Claude Opus 5.5): auditas, pakeitimų
įgyvendinimas ir patikros paleidimas. Sprendimus peržiūrėjo autorius.
Sutarties taisyklės, apskaita, teisės, saugyklos pakavimas ir ABI nekeisti.

| Sritis | Pakeitimas | Patikra |
|---|---|---|
| Diegimo duomenys | `npm run demo` ir `demo:local` nebeperrašo `deployments/31337.json`; failą rašo tik `deploy:local` ir `deploy:sepolia` | 2 regresijos testai; vietiniame mazge failo SHA-256 prieš ir po `demo:local` sutampa |
| Git versija | ZIP kopijoje `sourceCommit` – `unknown`; Sepolia diegimui reikia Git kopijos be neįrašytų pakeitimų | Testas su laikinu ne Git katalogu |
| Skaitomumas | Lietuviški vidiniai pavadinimai `scripts/`, `test/` ir pagalbinėse sutartyse; `gas.js` scenarijai išskaidyti į atskiras funkcijas | 121 ankstesnis testas išliko ir praeina; `gas.js` rezultatai iki kvitų sutampa su ankstesne versija |
| Versijų palyginimas | Vietoje `hardhat.config.js` teksto lyginami faktiški kompiliavimo ir tinklo nustatymai | v0.2 ir pateikiamos versijos nustatymai sutampa |
| Saugyklos aprašas | Ištaisytas komentaras: 6 užimami lizdai, 4 užpildomi | Kompiliatoriaus `storageLayout` ir `eth_getStorageAt` testas |
| Matavimai | Atnaujinti `reports/reference` iš įrašyto commit `4f79ca4` | 125/125; palyginimas su v0.2 – [validation.md](validation.md) |

Svarbiausi pervadinimai: `checkDeployment` → `tikrintiDiegima` (senas pavadinimas
paliktas suderinamumui), `paruostiDarboKopija` → `gautiDarboDuomenis`,
`main` → `vykdytiGasAnalize` / `palygintiVersijas`, `changes` → `funkcijuAprasai`,
`checkTotals` → `tikrintiBendraApskaita`, `disputedJob` → `sukurtiGincijamaDarba`,
`receiver` → `gavejas`, `id` → `darboId`.

Pervadinimai nekeičia elgsenos, tačiau keičia kompiliatoriaus metaduomenis, todėl
vykdomo kodo maiša nauja. Ankstesnė v0.1 pertvarka (atskiras `jobCount` didinimas ir
`uzsakovoDalis` kintamasis) palikta dėl aiškumo; ji kainuoja 2–21 gas
([gas analizė](gas.md)).

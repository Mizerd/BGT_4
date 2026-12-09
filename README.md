# BGT 4 užduotis – TrustEscrow · v0.3

Paslaugų apmokėjimas per Solidity sutartį. Užsakovas įneša ETH, vykdytojas pateikia
darbo rezultatą, o mokėjimas atlaisvinamas po patvirtinimo arba ginčo sprendimo.
Porinis projektas: sutartis, testai ir diegimo įrankiai (1 studentas) bei MetaMask
DApp aplanke `frontend/` (2 studentas, [7 skyrius](#7-dapp)).

## 1. Problema ir modelis

Užsakovas nenori mokėti iš anksto, o vykdytojas – dirbti be garantijos, kad jam
bus sumokėta. Sutartis laiko įmoką ir pagal darbo būseną bei terminus nustato,
kam priklauso lėšos.

| Dalyvis | Teisės |
|---|---|
| Užsakovas | Sukuria ir finansuoja darbą, gali atšaukti nepriimtą darbą, patvirtinti rezultatą, pradėti ginčą ir atsiimti grąžinamą įmoką. |
| Vykdytojas | Priima darbą, pateikia rezultato maišą, gali grąžinti įmoką užsakovui, pradėti ginčą ir atsiimti atlygį. |
| Arbitras | Per 7 dienas paskirsto ginčo sumą tarp abiejų šalių. |

Kiekvieno darbo apskaita atskira, o trijų jo dalyvių adresai turi skirtis.
Lėšos skaičiuojamos sveikaisiais `wei` ir atsiimamos atskira transakcija.

| Bazinis prekybos modelis | TrustEscrow |
|---|---|
| Viena prekė ir vienas užsakymas | Neribotas nepriklausomų darbų skaičius, atskira kiekvieno apskaita |
| Kurjeris tik pažymi pristatymą | Arbitras gali padalyti sumą bet kokia wei proporcija |
| Atšaukimas tik prieš patvirtinimą | Atšaukimas, vykdytojo grąžinimas, grąža po termino, mokėjimas nesulaukus peržiūros |
| Terminų nėra | Darbo, peržiūros ir ginčo terminai pagal bloko laiką, neveikiančio arbitro taisyklė |

## 2. Sekų diagramos

Darbo eiga suskirstyta į keturis etapus. Kiekviena diagrama rodo vieną etapą, o
pastabos virš sutarties rodo darbo būseną po kiekvieno kvietimo. Pasibaigus darbui
lėšos niekam nesiunčiamos automatiškai: kiekvienas gavėjas jas atsiima pats (2.5).
Diagramų SVG failai generuojami komanda `python3 docs/diagrams/generate.py`.

![Sukūrimas ir priėmimas – sekų diagrama](docs/diagrams/seka-1-sukurimas.svg)

![Vykdymas – sekų diagrama](docs/diagrams/seka-2-vykdymas.svg)

![Peržiūra – sekų diagrama](docs/diagrams/seka-3-perziura.svg)

![Ginčas – sekų diagrama](docs/diagrams/seka-4-gincas.svg)

![Lėšų atsiėmimas – sekų diagrama](docs/diagrams/seka-5-atsiemimas.svg)

`withdraw` išmoka visą kvietėjo `balances` likutį iš visų jo darbų. Arbitras lėšų negauna.

Darbo priėmimo ir pateikimo terminas tikrinamas pagal bloko laiką. Paskutinė
termino sekundė įskaičiuojama. Vykdytojas bet kuriuo nebaigtu etapu gali grąžinti
visą įmoką užsakovui (`refundClient`). Jei arbitras neatsako per 7 dienas, bet kuri
darbo šalis gali padalyti ginčo sumą pusiau.

## 3. Būsenos

![Darbo būsenų diagrama](docs/diagrams/busenos.svg)

`Completed`, `Cancelled` ir `Resolved` yra galutinės būsenos. Užbaigus darbą
įmoka perkeliama iš `totalLocked` į asmeninius `balances`; iš jų lėšos atsiimamos.

## 4. Paleidimas

Reikia Node.js 24 ir npm; versijų palyginimui – Git ir `tar`. Projekto aplanke:

```sh
npm ci
npm test
npm run demo
npm run gas
```

Testai, demonstracija ir gas matavimas naudoja atskirus laikinus Hardhat tinklus
ir `deployments/` failų nekeičia. Sąsajai skirtas vietinis mazgas paleidžiamas
pirmame terminale (`npm run node`), o kitame:

```sh
npm run deploy:local
npm run check:local
npm run demo:local
```

| Parametras | Reikšmė |
|---|---|
| RPC / chain ID | `http://127.0.0.1:8545` / `31337` |
| Paskyros | Mazgo paskyros 0–3 atitinka užsakovą, vykdytoją, arbitrą ir pašalinį dalyvį. |
| Sutarties adresas ir ABI | `deploy:local` įrašo į `deployments/31337.json`, `deploy:sepolia` – į `deployments/11155111.json`. |
| Sepolia sutartis | [`0xfC032df69A7EAAA547a002713216ac7700Aa2F60`](https://sepolia.etherscan.io/address/0xfC032df69A7EAAA547a002713216ac7700Aa2F60) (chain ID `11155111`) |
| Atskiras ABI | `integration/TrustEscrow.abi.json`, atnaujinamas su `npm run export:abi`. |
| Patikrinti įrankiai | Node.js 24, Hardhat 2.30.0, ethers 6.17.0, Solidity 0.8.28. |

`check:local` patikrina, kad diegimo faile nurodytu adresu yra tas pats sukompiliuotas
kodas, ABI, šaltinio maiša ir diegimo kvitas. `demo:local` įdiegia atskirą
demonstracijos sutartį ir diegimo failo neperrašo, todėl sąsaja toliau naudoja
`deploy:local` adresą. Diegimas įrašo Git commit; ZIP kopijoje jis pažymimas
`unknown`, o Sepolia diegimui reikia Git kopijos be neįrašytų pakeitimų.
[Sąsajos prijungimas](docs/integration.md) · [Sepolia instrukcija](docs/testnet.md).

## 5. Veiksmai ir patikra

| Veiksmas | Sutarties funkcija | Kas / leidžiama būsena |
|---|---|---|
| Sukurti ir finansuoti | `createJob(...)` + ETH | Užsakovas; naujas darbas |
| Priimti / pateikti rezultatą | `acceptJob` / `submitWork` | Vykdytojas; `Funded` / `InProgress`, iki termino |
| Patvirtinti rezultatą | `approveWork` | Užsakovas; `Submitted` |
| Atšaukti | `cancelJob` | Užsakovas; `Funded` |
| Grąžinti įmoką užsakovui | `refundClient` | Vykdytojas; bet kuri nebaigta būsena |
| Susigrąžinti vėluojančio darbo įmoką | `refundExpiredJob` | Užsakovas; `InProgress`, terminas pasibaigęs |
| Gauti mokėjimą nesulaukus atsakymo | `claimAfterDeadline` | Vykdytojas; `Submitted`, peržiūra pasibaigusi |
| Pradėti / išspręsti ginčą | `openDispute` / `resolveDispute` | Darbo šalis / arbitras; `Submitted` / `Disputed`, iki termino |
| Užbaigti neatsakytą ginčą | `expireDispute` | Darbo šalis; `Disputed`, pasibaigęs 7 dienų terminas |
| Atsiimti priskirtas lėšas | `withdraw` | Teigiamas asmeninis `balances` likutis |
| Skaityti darbus / apskaitą | `getJob`, `getJobs`, `jobCount`, `balances`, `totalLocked`, `totalWithdrawable` | Skaitymas be transakcijos |

Peržiūros laikotarpis – nuo 1 sekundės iki 30 dienų, darbo terminas – ne daugiau
kaip 365 dienos nuo sukūrimo, įmoka – 1 – `2^96 − 1` wei. Pavadinimas: 1–120 UTF-8 baitų.
`getJobs(offset, limit)` grąžina iki 50 darbų. Argumentai, įvykiai ir klaidos –
[sąsajos apraše](docs/integration.md).

| Testų grupė | Kas tikrinama | Praėjo |
|---|---|---:|
| Eiga, atšaukimas, teisės, terminai, ginčai (v0.1) | Pagrindinės taisyklės ir ribinės sekundės | 25/25 |
| Arbitro neveikimas, įvestys, veiksmų tvarka, teisių atskyrimas | Ribos, netinkama tvarka, kiekviena rolė prieš kiekvieną veiksmą | 51/51 |
| Kelių darbų apskaita ir puslapiai | Persipynę mokėjimai, kreditai, `getJobs` ribos | 13/13 |
| Vykdytojo grąžinimas | Visos nebaigtos būsenos, teisės, kiti darbai | 10/10 |
| Saugomų laukų ribos | 96 bitų suma, terminai, užpildyti saugyklos lizdai | 4/4 |
| Gavėjo elgsena ir priverstinis ETH | Atmestas ETH, pakartotinis `withdraw`, atgaliniai kvietimai | 9/9 |
| Diegimo duomenys | Patikra, demonstracija neperrašo failo, ZIP kopija, Sepolia įrodymų skriptas | 15/15 |

Iš viso 127/127. Kiekvienas atmetimo testas palygina darbo laukus, apskaitą,
dalyvių kreditus ir sutarties likutį prieš ir po nesėkmingos transakcijos.
Demonstracija patikrina mokėjimą, atšaukimą, vykdytojo grąžinimą ir pašalinio
dalyvio atmetimą; po atsiėmimų sutarties likutis – 0 wei.

## 6. Gas ir skaitymas

`npm run gas` atskirame Hardhat tinkle (chain ID `31337`, kodas `4f79ca4`) įvykdo
7 scenarijus ir 35 patvirtintas transakcijas; `gasUsed` imamas iš tikrų kvitų.

| Funkcija | Pakeičiami duomenys | v0.2 | v0.3 |
|---|---|---:|---:|
| `createJob` | Naujas darbas, dalyviai, įmoka ir terminai | 227689 | 161563 |
| `acceptJob` | Darbo būsena | 51853 | 32833 |
| `submitWork` | Rezultato maiša, peržiūros terminas, būsena | 82292 | 56349 |
| `resolveDispute` | Du kreditai pagal arbitro sprendimą | 109260 | 105599 |
| `withdraw` | Kredito sumažinimas ir ETH pervedimas | 49892 | 49892 |

Darbo sukūrimas brangiausias, nes užpildo daugiausia naujų saugyklos lizdų.
v0.3 darbo įrašas užima 6 lizdus vietoj 11, o `createJob` užpildo 4 vietoj 7
([saugyklos išdėstymas](docs/gas.md#saugyklos-išdėstymas)).
Pirmojo `createJob` mokestis (`gasUsed × effectiveGasPrice`):
`161563 × 1771086255 = 286142008616565 wei`, arba **0,000286142008616565 ETH**;
atskirai į sutartį pervesta **0,01 ETH** įmoka. `eth_call` → `getJob(0)` nesukūrė
transakcijos ir nepaėmė mokesčio: bloko numeris, nonce, balansai ir darbo duomenys
nepasikeitė. [Visos funkcijos ir paaiškinimai](docs/gas.md).

## 7. DApp

Naršyklės sąsaja `frontend/` aplanke: skaitymai ir transakcijos eina per MetaMask,
palaikomi Hardhat Local (`31337`) ir Sepolia (`11155111`). Projekto šaknyje:

```sh
npm --prefix frontend run setup   # vieną kartą: priklausomybės ir kompiliavimas
npm --prefix frontend run local   # Hardhat mazgas, diegimas ir sąsaja
npm --prefix frontend start       # tik sąsaja, pvz. Sepolia tinklui
```

Atidaryti <http://127.0.0.1:5173>. Sąsaja pagal MetaMask chain ID paima
`deployments/<chainId>.json` ir patikrina, kad adresu esančio kodo `keccak256`
sutampa su `runtimeCodeHash`. Paskyrų importas, rolės ir testai –
[DApp aprašas](frontend/README.md).

| Mygtukas | Sutarties funkcija | Rolė |
|---|---|---|
| Create contract | `createJob` + ETH | Bet kuri paskyra; ji tampa užsakovu |
| Cancel contract | `cancelJob` | Užsakovas |
| Accept contract | `acceptJob` | Vykdytojas |
| Deliver work | `submitWork` | Vykdytojas |
| Approve work | `approveWork` | Užsakovas |
| Refund after deadline | `refundExpiredJob` | Užsakovas |
| Claim payment | `claimAfterDeadline` | Vykdytojas |
| Open dispute / Split expired dispute | `openDispute` / `expireDispute` | Užsakovas arba vykdytojas |
| Resolve dispute | `resolveDispute` | Arbitras |
| Refund client | `refundClient` | Vykdytojas |
| Withdraw | `withdraw` | Paskyra su kreditu |
| Sąrašas, kreditas, likučiai | `jobCount`, `getJobs`, `balances`, `totalLocked`, `totalWithdrawable` | Skaitymas be transakcijos |

Ekranvaizdžiai – [`frontend/docs/screenshots/`](frontend/docs/screenshots/):

| Neprisijungus | Sutartis atmeta svetimą paskyrą |
|---|---|
| ![Neprisijungus](frontend/docs/screenshots/01-not-connected.png) | ![Sutartis atmeta](frontend/docs/screenshots/05-contract-refused.png) |

## 8. Testų rezultatai

Paleista 2026-12-09, Node.js 26.12.0.

| Rinkinys | Komanda | Rezultatas |
|---|---|---:|
| Sutartis ir diegimo įrankiai (5 skyrius) | `npm test` | 127/127 |
| DApp modelis, serveris ir įrankiai | `npm --prefix frontend test` | 46/46 |
| DApp naršyklėje, lokalus Hardhat | `npm --prefix frontend run test:gui` | 42/42 ([DApp aprašas](frontend/README.md#testų-rezultatai)) |
| Tikras MetaMask plėtinys | `npm --prefix frontend run test:metamask` | 11/11 ([DApp aprašas](frontend/README.md#testų-rezultatai)) |

## 9. Sepolia demonstracija

Sutartis [`0xfC032df69A7EAAA547a002713216ac7700Aa2F60`](https://sepolia.etherscan.io/address/0xfC032df69A7EAAA547a002713216ac7700Aa2F60)
įdiegta iš commit `c2fbb75`. Scenarijus per DApp su trimis skirtingomis paskyromis ir
įrodymų skriptas – [Sepolia instrukcija](docs/testnet.md#2-dapp-scenarijus-sepolia-tinkle).
Visos šio adreso transakcijos su grafine suvestine (atnaujinama `npm --prefix frontend run dashboard:sepolia`) –
[DApp transakcijų suvestinė](frontend/README.md#transakcijų-suvestinė).

| # | Funkcija | Paskyra | Įvykis | Transakcija |
|---:|---|---|---|---|
| 1 | `createJob` | Užsakovas | `JobCreated` | TODO: tx maiša |
| 2 | `acceptJob` | Vykdytojas | `JobAccepted` | TODO: tx maiša |
| 3 | `submitWork` | Vykdytojas | `WorkSubmitted` | TODO: tx maiša |
| 4 | `approveWork` | Užsakovas | `JobCompleted` | TODO: tx maiša |
| 5 | `withdraw` | Vykdytojas | `Withdrawal` | TODO: tx maiša |

## 10. Versijos ir DI peržiūra

| Žyma | Turinys |
|---|---|
| `v0.1` | Modelis, diagramos, sutartis, vietinis diegimas ir demonstracija (25/25 testų); DApp pradžia |
| `v0.2` | Arbitro neveikimo taisyklė, puslapiai, diegimo patikra, ABI, gas; DApp su MetaMask. Bazinė versija prieš DI peržiūrą |
| `v0.3` | DI peržiūros pakeitimai sutartyje ir DApp, Sepolia diegimas, galutiniai aprašai |

Tuo pačiu 125 testų rinkiniu v0.2 (`061d110`) praeina 109/125, v0.3 (`4f79ca4`) –
125/125; nepraeinantys testai atitinka tikrus elgsenos skirtumus. DApp abi versijos
tuo pačiu GUI testu praeina 39/39, o v0.3 siunčia 23 % mažiau sutarties skaitymų.

| Dalis | DI peržiūra | Palyginimas |
|---|---|---|
| Sutartis | [docs/review.md](docs/review.md) | [docs/validation.md](docs/validation.md) · [rezultatai](reports/reference/comparison.json) |
| DApp | [frontend/docs/review.md](frontend/docs/review.md) | [frontend/docs/validation.md](frontend/docs/validation.md) |

## 11. Ribos ir indėlis

`workHash` susieja pateikimą su už grandinės saugomu rezultatu. Darbo kokybę
vertina dalyviai. Pasibaigus terminui veiksmą turi iškviesti dalyvis.
Arbitrui neatsakius per 7 dienas, bet kuri darbo šalis gali padalyti įmoką pusiau;
nelyginis paskutinis wei tenka užsakovui. [Terminai ir ribos](docs/rules.md) ·
[Sutarties patikra](docs/security.md). Testai patikrina aprašytus scenarijus, bet
neįrodo visų galimų klaidų nebuvimo.

| Dalis | Atsakomybė / būsena |
|---|---|
| Rokas Smetonis, 1 studentas | Sutartis, testai, diegimo įrankiai, ABI, gas analizė, peržiūra ir techniniai aprašai. Atlikta. |
| 2 studentas | DApp (`frontend/`): MetaMask, veiksmai, skaitymas, testai, DI peržiūra ir ekranvaizdžiai. Atlikta. |
| Sepolia diegimas | Atlikta: [diegimo transakcija](https://sepolia.etherscan.io/tx/0x65a4e2391b2e6870ad77846f7d4e2f84734881f93e134ff69a3333bd8a236da3), kodas `c2fbb75`. |
| Sepolia DApp scenarijus | Instrukcija ir įrodymų skriptas paruošti, transakcijos dar neatliktos ([9 skyrius](#9-sepolia-demonstracija)). |

Šaltiniai: VU BGT 4 užduoties formuluotė (2026),
[Solidity](https://docs.soliditylang.org/en/v0.8.28/),
[Hardhat 2](https://v2.hardhat.org/hardhat-runner/docs/getting-started),
[ethers 6](https://docs.ethers.org/v6/), [MetaMask](https://docs.metamask.io/).

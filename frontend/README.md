# TrustEscrow DApp

TrustEscrow – decentralizuota paslaugų apmokėjimo sistema. Užsakovas perveda ETH į išmaniąją sutartį, vykdytojas priima ir atlieka darbą, o užsakovas patvirtina rezultatą. Numatytas atšaukimas, lėšų grąžinimas, terminai ir ginčų sprendimas pasitelkiant arbitrą. Sutartis tikrina dalyvių teises ir neleidžia pakartotinai atsiimti tų pačių lėšų.

## Atlikti darbai

### v0.1 – išmanioji sutartis (1 studentas)

Sukurta Solidity sutartis su užsakovo, vykdytojo ir arbitro rolėmis, darbų būsenomis, ETH apskaita, įvykiais ir automatiniais testais.

### v0.2 – DApp (2 studentas)

Sukurta naršyklės sąsaja, kurioje galima:

- prisijungti per MetaMask, matyti aktyvią paskyrą, tinklą, balansus ir darbus;
- sukurti, priimti, pristatyti ir patvirtinti darbą, atsiimti ar susigrąžinti ETH;
- atšaukti darbą, atidaryti ir išspręsti ginčą, vykdyti terminų scenarijus;
- matyti transakcijų eigą ir suprantamas klaidas; keičiant MetaMask paskyrą atnaujinamos rolės ir galimi veiksmai.

Darbui pristatyti naudojama failo SHA-256 maiša (ji patvirtina failo atitikimą). Sąsaja palaiko lietuvių ir anglų kalbas, šviesią bei tamsią temas ir mobiliuosius ekranus. Duomenys skaitomi tiesiai iš sutarties; veiksmų leidimus tikrina pati sutartis.

| GUI veiksmas | Sutarties funkcija |
|---|---|
| Sukurti / priimti darbą | `createJob` / `acceptJob` |
| Pristatyti / patvirtinti | `submitWork` / `approveWork` |
| Atšaukti / grąžinti lėšas | `cancelJob` / `refundClient` / `refundExpiredJob` |
| Ginčas / sprendimas | `openDispute` / `resolveDispute` / `expireDispute` |
| Atsiimti lėšas | `claimAfterDeadline` / `withdraw` |

### v0.3 – DI peržiūra ir patobulinimai (2 studentas)

Naudotas Claude Code (Claude Opus 5.5). Pagerintas sutarties nuskaitymas ir MetaMask transakcijų apdorojimas, pridėtos patogesnės nuorodos bei paleidimas viena komanda. Lyginant su v0.2, abu variantai praėjo 39/39 tuos pačius GUI testus, o `eth_call` užklausų sumažėjo 23 % (473 → 363). [DI peržiūra](docs/review.md) · [Palyginimas](docs/validation.md).

## Paleidimas

Reikia Node.js 24+, Hardhat 2.30.0, Solidity 0.8.28, ethers.js 6.17.0 ir MetaMask. Projekto šaknyje:

```bash
npm --prefix frontend run setup
npm --prefix frontend run local
```

Atidaryti http://127.0.0.1:5173, MetaMask pasirinkti **Switch to Hardhat Local** (RPC http://127.0.0.1:8545, chain ID 31337) ir **Connect MetaMask**. Bandymams į MetaMask importuoti `npm run node` rodomas Hardhat paskyras: #0 – užsakovas, #1 – vykdytojas, #2 – arbitras, #3 – neleistinų veiksmų patikrai.

Sutarties adresą ir ABI sąsaja gauna iš `deployments/31337.json` (Sepolia – `deployments/11155111.json`). Pradėti iš naujo galima išjungus ir iš naujo paleidus lokalų mazgą, išvalius MetaMask veiklos duomenis ir perkrovus puslapį.

## Testai

```bash
npm --prefix frontend test
npm --prefix frontend run test:gui
METAMASK_EXTENSION=/kelias/iki/metamask npm --prefix frontend run test:metamask
npm test  # projekto šaknyje: sutarties testai
```

| Patikra | Rezultatas |
|---|---:|
| DApp modelio, serverio ir įrankių testai | 46/46 |
| GUI testai (Playwright) | 42/42 |
| Tikro MetaMask testai | 11/11 |
| Solidity sutarties testai (1 studentas) | 125/125 |

Testuota sėkminga eiga, dalyvių teisės, neteisingi veiksmai, ginčai, grąžinimai, MetaMask patvirtinimas / atmetimas ir paskyrų keitimas.

## Sepolia

Sutartis įdiegta Sepolia tinkle (11155111), o DApp gali prie jos prisijungti per **Switch to Sepolia**. Adresas ir ABI: [deployments/11155111.json](../deployments/11155111.json). Atliktos `createJob` ir `refundClient` transakcijos; visas pagrindinis scenarijus Sepolia dar neatliktas. Transakcijų suvestinė (atnaujinama `npm run dashboard:sepolia`):

<!-- sepolia-dashboard:start -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/sepolia-dashboard-dark.svg">
  <img alt="TrustEscrow Sepolia transakcijų suvestinė" src="docs/sepolia-dashboard-light.svg">
</picture>

Pilnas scenarijus (sukurti → priimti → pristatyti → patvirtinti → atsiimti): dar neatliktas.

| Laikas (UTC) | Funkcija | Sutartis | Siuntėjas | Blokas | Gas | Mokestis, ETH | Įvykiai | Transakcija |
|---|---|---|---|---:|---:|---:|---|---|
| 2026-12-09 20:31 | `createJob` | #0 | `0x60f6…0CA8` | 12304455 | 689523 | 0.001034 | `JobCreated` | [0xe45c…23b4](https://sepolia.etherscan.io/tx/0xe45c95614c624fd4abf798c31b9f6d5a28e22335bff71fb3790208d9e7f223b4) |
| 2026-12-09 20:33 | `refundClient` ¹ | #0 | `0x7aC5…d4B5` | 12304467 | 483223 | 0.000725 | `ClientRefunded` | [0xf712…2317](https://sepolia.etherscan.io/tx/0xf7128c294e52f43fdf835146694b71d660931942e1df2661df50c1da183e2317) |

¹ Siųsta per MetaMask išmaniąją paskyrą (EIP-7702): išorinės transakcijos gavėjas – kita sutartis, funkcija nustatyta pagal TrustEscrow įvykį.
<!-- sepolia-dashboard:end -->

## Ekranvaizdžiai

| Neprisijungus | Sukurtas darbas |
|:---:|:---:|
| ![Neprisijungus](docs/screenshots/01-not-connected.png) | ![Sukurtas darbas](docs/screenshots/02-job-created.png) |

| Išspręstas ginčas | Sutartis atmeta svetimą paskyrą |
|:---:|:---:|
| ![Išspręstas ginčas](docs/screenshots/03-dispute-resolved.png) | ![Sutartis atmeta](docs/screenshots/05-contract-refused.png) |

| Telefonas (390 px) | Lietuvių kalba |
|:---:|:---:|
| <img src="docs/screenshots/04-mobile-390.png" alt="Telefonas" width="260"> | ![Lietuvių kalba](docs/screenshots/06-lithuanian.png) |

## Šaltiniai ir indėlis

Naudoti Hardhat, ethers.js, MetaMask ir Playwright. Svetimo kodo neperimta.

- **1 studentas (Rokas Smetonis):** Solidity sutartis, diegimas, sutarties testai, Sepolia ir gas analizė.
- **2 studentas (Mykolas Skaisgiris):** `frontend/` sąsaja, integracija su MetaMask, GUI testai, dokumentacija.

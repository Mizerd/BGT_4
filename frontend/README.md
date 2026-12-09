# TrustEscrow DApp · v0.3

Naršyklės sąsaja `TrustEscrow` sutarčiai. Visi skaitymai ir transakcijos eina per
MetaMask (`window.ethereum`), duomenys imami tiesiai iš sutarties. Palaikomi
**Hardhat Local** (`31337`) ir **Sepolia** (`11155111`) tinklai.

## Reikalavimai ir versijos

| Įrankis | Versija |
|---|---|
| Node.js / npm | 24 ar naujesnis (tikrinta su 26.12.0 / 11.20.0) |
| Hardhat / Solidity | 2.30.0 / 0.8.28 (projekto šaknis) |
| ethers.js | 6.17.0 |
| MetaMask | 13.60.0, Chromium naršyklėje |
| DM Sans šriftas (`@fontsource-variable/dm-sans`, OFL) | 5.3.1 |
| Playwright (tik testams) | 1.65.2 |

Projekto šaknyje turi būti įvykdyta `npm ci` ir `npm run compile`.

## Paleidimas lokaliai

Projekto šaknyje:

```sh
npm --prefix frontend run setup   # vieną kartą: priklausomybės ir kompiliavimas
npm --prefix frontend run local   # Hardhat mazgas, diegimas ir sąsaja
```

`local` paleidžia mazgą, jei jo dar nėra, įdiegia sutartį, jei jos nėra ar kodas
pasikeitė, ir paleidžia sąsają; Ctrl+C sustabdo viską. Tas pats rankiniu būdu:
`npm run node` (1 terminalas), `npm run deploy:local` (2 terminalas), aplanke
`frontend` – `npm ci` ir `npm start`.

Toliau:

1. Atidaryti <http://127.0.0.1:5173>
2. Paspausti **Switch to Hardhat Local** ir patvirtinti tinklo pridėjimą MetaMask
   (RPC `http://127.0.0.1:8545`, chain ID `31337`).
3. Į MetaMask importuoti paskyras #0–#3 iš `npm run node` išvesties
   (*Add wallet → Import an account*, įklijuoti *Private Key*). Tai vieši
   Hardhat testiniai raktai – tikruose tinkluose jų nenaudoti ir niekur nesaugoti.
4. Paspausti **Connect MetaMask** ir pažymėti visas importuotas paskyras.

Rolės sutampa su `npm run deploy:local` išvestimi:

| Rolė | Hardhat paskyra | Adresas |
|---|---|---|
| Užsakovas (sukuria darbą) | #0 | `0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266` |
| Vykdytojas | #1 | `0x70997970C51812dc3A010C7d01b50e0d17dc79C8` |
| Arbitras | #2 | `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` |
| Pašalinis (neleistiniems veiksmams) | #3 | `0x90F79bf6EB2c4f870365E785982E1f101E93b906` |

Užsakovu tampa paskyra, kuri sukuria darbą; vykdytojo ir arbitro adresai
įrašomi formoje. Veikiama vis kito dalyvio vardu, keičiant paskyrą MetaMask.

**Kaip sąsaja gauna adresą ir ABI.** `npm run deploy:local` įrašo
`deployments/31337.json` (adresas, ABI, vykdomo kodo `keccak256`). `server.js`
jį pateikia adresu `/deployments/31337.json`, o puslapis paima failą pagal
MetaMask tinklo chain ID ir patikrina, kad tuo adresu esantis kodas sutampa
su įrašyta maiša. Sepolia atveju naudojamas `deployments/11155111.json`.

**Pradėti iš naujo nuo pradinės būsenos:** sustabdyti mazgą (Ctrl+C), vėl paleisti
`npm --prefix frontend run local` (arba `npm run node` ir `npm run deploy:local`), MetaMask išvalyti
*Settings → Advanced → Clear activity tab data* ir perkrauti puslapį.

Jei tinklas pridėtas jau prisijungus ir MetaMask atmeta transakciją, paspausti
**Edit connection** ir patvirtinti dar kartą.

Terminams tikrinti lokalų laiką galima pasukti (veikia tik su `127.0.0.1` ir chain
`31337`):

```sh
npm run chain -- time
npm run chain -- advance 8d
```

## Sepolia

Sutartis jau įdiegta, adresas ir ABI – [`deployments/11155111.json`](../deployments/11155111.json).
Paleisti `npm start`, paspausti **Switch to Sepolia** ir prisijungti. Paskyroms
reikia Sepolia testinio ETH. Kiekviena transakcija skiltyje *Activity* rodoma su visa
maiša, mygtuku *Copy* ir Etherscan nuoroda; *Copy all* nukopijuoja visas maišas.

### Transakcijų suvestinė

Suvestinė sudaroma iš tikrų Sepolia kvitų ir TrustEscrow įvykių (nuo diegimo bloko).
Atnaujinti po naujų transakcijų: `npm run dashboard:sepolia` (naudoja `SEPOLIA_RPC_URL`,
jei nustatytas, kitaip viešą RPC). Komanda perrašo šią skiltį ir
`docs/sepolia-dashboard-light.svg` / `-dark.svg`.

<!-- sepolia-dashboard:start -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/sepolia-dashboard-dark.svg">
  <img alt="TrustEscrow Sepolia transakcijų suvestinė" src="docs/sepolia-dashboard-light.svg">
</picture>

Pilnas scenarijus (sukurti → priimti → pristatyti → patvirtinti → atsiimti): **dar neatliktas**.

| Laikas (UTC) | Funkcija | Sutartis | Siuntėjas | Blokas | Gas | Mokestis, ETH | Įvykiai | Transakcija |
|---|---|---|---|---:|---:|---:|---|---|
| 2026-12-09 20:31 | `createJob` | #0 | `0x60f6…0CA8` | 12304455 | 689523 | 0.001034 | `JobCreated` | [0xe45c…23b4](https://sepolia.etherscan.io/tx/0xe45c95614c624fd4abf798c31b9f6d5a28e22335bff71fb3790208d9e7f223b4) |
| 2026-12-09 20:33 | `refundClient` ¹ | #0 | `0x7aC5…d4B5` | 12304467 | 483223 | 0.000725 | `ClientRefunded` | [0xf712…2317](https://sepolia.etherscan.io/tx/0xf7128c294e52f43fdf835146694b71d660931942e1df2661df50c1da183e2317) |

¹ Siųsta per MetaMask išmaniąją paskyrą (EIP-7702): išorinės transakcijos gavėjas – kita sutartis, funkcija nustatyta pagal TrustEscrow įvykį.
<!-- sepolia-dashboard:end -->

## Sąsaja

- Viršuje: tinklas ir aktyvi paskyra. Po ja – kreditas TrustEscrow sutartyje
  (*Escrow credit*), piniginės ETH balansas, mygtukai *New contract* ir *Withdraw*,
  sutarties adresas ir grandinės laikas.
- Skiltys *Contracts* ir *Activity*. *Contracts*: darbų sąrašas, filtras
  *All contracts / My contracts*, pasirinkto darbo duomenys, jūsų
  rolė (*Client, Freelancer, Arbitrator, No role*) ir terminai pagal grandinės laiką.
- Kiekvienai rolei rodomi tik jai leidžiami veiksmai. Per anksti ar per vėlai
  atliekami veiksmai išjungti, šalia nurodyta, kada jie bus galimi.
- Transakcijų būsenos: *confirm in MetaMask*, *pending* (su maiša), *confirmed*
  (su bloku), *rejected* (atmesta MetaMask) ir *failed* (su sutarties klaidos
  paaiškinimu). Prieš siunčiant transakcija patikrinama `eth_call`, todėl
  neleidžiamas veiksmas nepasiekia MetaMask lango.
- Paskyros keitimas atnaujina roles be perkrovimo, tinklo keitimas perkrauna puslapį.
- Antraštėje kalbos jungiklis **EN / LT** ir temos mygtukas. Numatyta tamsi tema;
  pasirinkimai išsaugomi naršyklėje. Sąsajos tekstai lietuviškai – `src/i18n.js`.
- *Deliver work* – privalomas vykdytojo žingsnis: sutartyje įrašoma pristatyto failo
  SHA-256 maiša (failas lieka įrenginyje) ir prasideda užsakovo peržiūros laikas.
  Užsakovas failą su maiša gali palyginti per *Check a file against the work hash*.
- **Show all actions** parodo visus veiksmus bet kuriai paskyrai. Taip
  demonstruojama, kad teises tikrina pati sutartis: pvz. vykdytojui paspaudus
  *Approve work*, sutartis veiksmą atmeta ir rodoma jos klaida.

| Mygtukas | Sutarties funkcija | Kas | Kada |
|---|---|---|---|
| New contract | `createJob` (su įmoka) | bet kuri paskyra | – |
| Cancel contract | `cancelJob` | užsakovas | Funded |
| Accept contract | `acceptJob` | vykdytojas | Funded, iki pristatymo termino |
| Deliver work | `submitWork` | vykdytojas | InProgress, iki pristatymo termino |
| Refund after deadline | `refundExpiredJob` | užsakovas | InProgress, po pristatymo termino |
| Approve work | `approveWork` | užsakovas | Submitted |
| Open dispute | `openDispute` | užsakovas ar vykdytojas | Submitted, iki peržiūros termino |
| Claim payment | `claimAfterDeadline` | vykdytojas | Submitted, po peržiūros termino |
| Resolve dispute | `resolveDispute` | arbitras | Disputed, per 7 dienas |
| Split expired dispute | `expireDispute` | užsakovas ar vykdytojas | Disputed, po 7 dienų |
| Refund client | `refundClient` | vykdytojas | Funded, InProgress, Submitted, Disputed |
| Withdraw | `withdraw` | paskyra su kreditu | – |

Skaitymui naudojami `jobCount`, `getJobs`, `totalLocked`, `totalWithdrawable` ir
`balances` – tai `eth_call` užklausos be transakcijų.

## Testai

```sh
npm test               # modelio, serverio ir įrankių testai
npm run check          # JavaScript sintaksė
npx playwright install chromium
npm run test:gui       # visi 12 veiksmų naršyklėje su lokaliu Hardhat mazgu
METAMASK_EXTENSION=/kelias/iki/metamask npm run test:metamask
```

`test:gui` paleidžia atskirą Hardhat mazgą laisvame prievade ir naudoja testinę
EIP-1193 piniginę: tikrina visus scenarijus (patvirtinimas, atšaukimas, grąžinimai,
terminai, ginčai), neleidžiamus veiksmus, atmestas transakcijas, paskyros ir tinklo
keitimą bei mobilų išdėstymą (390 ir 320 px).

`test:metamask` naudoja tikrą MetaMask plėtinį (išpakuotą Chrome versiją, tikrinta su
13.60.0) ir laisvą `8545` prievadą: prijungimas, tinklo pridėjimas, transakcijų
patvirtinimas ir atmetimas, paskyrų keitimas, ginčas, išmokėjimas ir Sepolia skaitymas.

## Testų rezultatai

| Rinkinys | Rezultatas |
|---|---|
| `npm test` (modelis, serveris, įrankiai, kalbos, suvestinė, simuliacija) | 46/46 |
| `npm run test:gui` (Playwright, testinė piniginė, lokalus Hardhat) | 42/42 (naujas dizainas, kalba ir tema); 39/39 v0.2 ir v0.3 palyginime |
| `npm run test:metamask` (tikras MetaMask 13.60.0) | 11/11 (`879d4b9`, prieš *Show all actions*) |
| Sutarties testai projekto šaknyje (`npm test`, 1 studentas) | 125/125 |

MetaMask testas rado dvi klaidas, kurios ištaisytos: prisijungus nepalaikomame
tinkle neatsinaujindavo antraštė, o tinklą pridėjus jau prisijungus MetaMask
atmesdavo transakcijas (4100) – tam skirtas mygtukas **Edit connection**.

## Ekranvaizdžiai

| Neprisijungus | Sukurtas darbas |
|---|---|
| ![Neprisijungus](docs/screenshots/01-not-connected.png) | ![Sukurtas darbas](docs/screenshots/02-job-created.png) |
| **Išspręstas ginčas** | **Sutartis atmeta svetimą paskyrą** |
| ![Išspręstas ginčas](docs/screenshots/03-dispute-resolved.png) | ![Sutartis atmeta](docs/screenshots/05-contract-refused.png) |

| **Telefonas (390 px)** | **Lietuvių kalba** |
| <img src="docs/screenshots/04-mobile-390.png" alt="Telefonas" width="260"> | ![Lietuvių kalba](docs/screenshots/06-lithuanian.png) |

## DI peržiūra ir palyginimas (v0.3)

Peržiūrai naudotas Claude Code su modeliu Claude Opus 5.5. Priimta: vienu metu tik
vienas sutarties nuskaitymas, pagreitintų ir atšauktų MetaMask transakcijų
atpažinimas, trumpesnis balansas, sutarties adresas su Etherscan nuoroda ir
paleidimas viena komanda; du pasiūlymai atmesti. Tuo pačiu GUI testu abi versijos
praeina 39/39, o v0.3 siunčia 23 % mažiau sutarties skaitymų (`eth_call` 473 → 363).
[Užklausos, radiniai ir sprendimai](docs/review.md) · [Palyginimas](docs/validation.md).

## Šaltiniai ir indėlis

Naudota: [ethers 6](https://docs.ethers.org/v6/) ir DM Sans šriftas (abu pateikiami iš `node_modules`),
[MetaMask](https://docs.metamask.io/), [Playwright](https://playwright.dev/),
[Hardhat 2](https://v2.hardhat.org/). Svetimo kodo neperimta; sutartis, jos ABI ir
diegimo skriptai – 1 studento.

| Dalis | Kas |
|---|---|
| Sutartis, jos testai, diegimo įrankiai, Sepolia diegimas, gas analizė | 1 studentas (Rokas Smetonis) |
| DApp (`frontend/`): MetaMask, veiksmai, skaitymas, testai, aprašai, v0.3 peržiūra | 2 studentas |

2 studento dalis (v0.2 ir v0.3) parašyta su Claude Code (Claude Opus 5.5) pagal
2 studento nurodymus; 2 studentas tikrino ir išbandė DApp, priėmė sprendimus ir gali
paaiškinti kodą. Plačiau – [DI peržiūra](docs/review.md).


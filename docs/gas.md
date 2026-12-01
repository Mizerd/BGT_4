# Transakcijos ir gas · v0.2

## 1. Atkartojimas

```sh
npm ci
npm run gas
```

Kiekvienas paleidimas sukuria atskirą vietinį Hardhat tinklą ir naują sutartį.
Veikiantis mazgas nereikalingas; vieši ir išoriniai vietiniai tinklai atmetami
prieš diegimą. Rezultatai rašomi į `reports/latest/gas.json` ir `gas.md`.
Išsaugotas matavimas: [kvitai ir įvestys](../reports/reference/gas.json),
[rezultatų lentelė](../reports/reference/gas.md).

| Sąlyga | Reikšmė |
|---|---|
| Tinklas / chain ID | Hardhat / `31337` |
| Kompiliatorius | Solidity `0.8.28`, optimizer 200, EVM Cancun |
| Pradinis bloko laikas | `2026-01-01T00:00:00Z`; tolesni laikai nustatyti scenarijuje |
| Darbai | 6 darbai, kiekvieno įmoka 0,01 ETH |
| Terminai | Pateikimas per 86 400 s, peržiūra 3 600 s, ginčas 7 dienos |
| Mokesčio ribos | `maxFeePerGas` 3 gwei, `maxPriorityFeePerGas` 1 gwei |

Patikrinami mokėjimas, atšaukimas, arbitro sprendimas ir trys neveikimo keliai.
Po kiekvieno scenarijaus gavėjai atsiima lėšas. Visos 31 scenarijų transakcijos
patvirtintos; galutinis sutarties likutis, rezervas ir atsiimamos lėšos lygūs 0.
Sutarties diegimo kvitas saugomas atskirai. JSON nurodo tikslų kodo commit,
šaltinio ir scenarijaus failų maišas, kompiliavimo nustatymus bei visas įvestis.

## 2. Išmatuotos sąnaudos

Lentelėje pateiktas pirmas kiekvienos funkcijos kvietimas. `gasUsed` paimtas
iš patvirtinto `eth_getTransactionReceipt`, ne iš limito ar įverčio.

| Funkcija | Pakeičiami duomenys | gasUsed |
|---|---|---:|
| `createJob` | Naujas darbas, dalyviai, įmoka, terminai | 227689 |
| `acceptJob` | Darbo būsena | 51853 |
| `submitWork` | Rezultato maiša, peržiūros terminas, būsena | 82292 |
| `approveWork` | Užbaigimas ir vykdytojo kreditas | 85164 |
| `cancelJob` | Atšaukimas ir užsakovo kreditas | 102152 |
| `refundExpiredJob` | Pavėluoto darbo grąža | 87180 |
| `claimAfterDeadline` | Mokėjimas pasibaigus peržiūrai | 87375 |
| `openDispute` | Ginčo būsena ir terminas | 57322 |
| `resolveDispute` | Du kreditai pagal arbitro paskirstymą | 109260 |
| `expireDispute` | Du kreditai pagal neveikimo taisyklę | 107702 |
| `withdraw` | Kredito sumažinimas ir ETH pervedimas | 49892 |

`createJob` brangiausias: sukuria daug naujų saugomų laukų ir išsiunčia išsamų
įvykį. `acceptJob` pakeičia vieną būseną; `submitWork` papildomai įrašo maišą
ir peržiūros terminą. Ginčo sprendimas priskiria lėšas dviem gavėjams, todėl
šiame scenarijuje kainuoja daugiau nei vieno gavėjo atlygio patvirtinimas.

Kainą lemia ir ankstesnės saugyklos reikšmės: pirmas `createJob` sunaudojo
227689 gas, kiti penki – 210589. Atšaukiant `Funded` būsena keičiama iš nulio,
o tvirtinant darbą jau pakeičiama nenulinė `Submitted` būsena. Argumentų baitai,
saugyklos įrašai, įvykiai ir ETH pervedimas kartu lemia galutinį `gasUsed`.
Tai šių konkrečių įvesčių rezultatai, ne visiems kvietimams pastovi kaina.

## 3. Mokestis ir pervedama suma

Pirmojo `createJob` kvitas: `gasUsed = 227689`,
`effectiveGasPrice = 1770651755 wei`.

`227689 × 1770651755 = 403157927444195 wei = 0,000403157927444195 ETH`.

Tai tinklo transakcijos mokestis. Atskirai sutartis gavo `value = 0,01 ETH`.
Šios transakcijos siuntėjo išlaida yra įmoka ir mokestis kartu.
`effectiveGasPrice` skaitomas iš tikro kvito; 3 gwei riba nenaudojama kaip
faktiškai sumokėta kaina. Net nekintant `gasUsed`, kitas tinklas ir blokas gali
turėti kitą mokestį. [Ethereum mokesčių paaiškinimas](https://ethereum.org/developers/docs/gas/).

## 4. Skaitymas per eth_call

Scenarijus atskirai išsiunčia tikrą `eth_call` su ABI užkoduotu `getJob(0)`.
Pilna užklausa, grąžinti baitai ir iškoduotas darbas saugomi JSON lauke `ethCall`.
Gauta būsena `Completed` (3) ir pradinė 0,01 ETH įmoka.

| Patikra | Prieš | Po |
|---|---:|---:|
| Bloko numeris | 32 | 32 |
| Užsakovo nonce | 16 | 16 |
| Sutarties likutis, wei | 0 | 0 |

Sutampa ir piniginės balansas, darbo duomenys bei visa apskaita. Mazgas vykdo
skaičiavimą, tačiau `eth_call` neįtraukia transakcijos į grandinę, nesukuria
transakcijos kvito ir neima tinklo transakcijos mokesčio. Būseną keičiantis
kvietimas siunčiamas kaip transakcija, patvirtinamas bloke ir turi mokamą kvitą.
[JSON-RPC metodai ir kvito laukai](https://ethereum.org/developers/docs/apis/json-rpc/).

Kodo commit `4389f1f` (v0.2 sutartis). Matavimas atliktas sutarties lygiu;
sąsajos veiksmų ir MetaMask patikra lieka bendrai DApp integracijai.

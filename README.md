# BGT 4 užduotis: TrustEscrow · v0.2

Paslaugų apmokėjimas per Solidity sutartį. Užsakovas įneša ETH, vykdytojas pateikia
darbo rezultatą, o mokėjimas atlaisvinamas po patvirtinimo arba ginčo sprendimo.
Tai porinio projekto pirmo studento dalis; interneto sąsaja dar nepridėta.

## 1. Problema ir modelis

Užsakovas nenori mokėti iš anksto, o vykdytojas – dirbti be garantijos, kad jam
bus sumokėta. Sutartis laiko įmoką, kol paaiškėja rezultatas, ir pati skaičiuoja,
kam lėšos priklauso. Nė viena šalis negali vienašališkai pasiimti visos sumos.

| Dalyvis | Teisės |
|---|---|
| Užsakovas | Sukuria ir finansuoja darbą, atšaukia nepriimtą darbą, patvirtina rezultatą. |
| Vykdytojas | Priima darbą, pateikia rezultato maišą ir atsiima priklausančias lėšas. |
| Arbitras | Per 7 dienas paskirsto ginčo sumą tarp abiejų šalių. |

Vienu metu gali veikti keli darbai su skirtingais dalyviais. Visų trijų dalyvių
adresai turi skirtis. Lėšos skaičiuojamos sveikaisiais `wei`; mokėjimas ir jo
atsiėmimas yra atskiros transakcijos.

| Bazinis prekybos modelis | TrustEscrow |
|---|---|
| Viena prekė ir vienas užsakymas | Neribotas nepriklausomų darbų skaičius, atskira kiekvieno apskaita |
| Kurjeris tik pažymi pristatymą | Arbitras gali padalyti sumą bet kokia wei proporcija |
| Atšaukimas tik prieš patvirtinimą | Atšaukimas, grąža po termino ir mokėjimas nesulaukus peržiūros |
| Terminų nėra | Darbo, peržiūros ir ginčo terminai pagal bloko laiką |

## 2. Sekų diagrama

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    actor A as Arbitras
    U->>S: createJob + ETH
    alt Darbas atšaukiamas prieš priėmimą
        U->>S: cancelJob
        U->>S: withdraw
        S-->>U: Grąžinamos lėšos
    else Darbas priimamas
        V->>S: acceptJob
        V->>S: submitWork
        alt Rezultatas patvirtinamas
            U->>S: approveWork
        else Ginčas per peržiūros terminą
            U->>S: openDispute
            alt Arbitras sprendžia per 7 dienas
                A->>S: resolveDispute
            else Arbitras neatsako
                U->>S: expireDispute
            end
            U->>S: withdraw, jei skirta grąža
        end
        V->>S: withdraw
        S-->>V: Skirta mokėjimo dalis
    end
```

1. Užsakovas sukuria darbą: nurodo vykdytoją, arbitrą, pavadinimą, terminą ir
   peržiūros trukmę, o kartu perveda visą įmoką.
2. Kol vykdytojas nepriėmė darbo, užsakovas gali jį atšaukti ir susigrąžinti įmoką.
3. Vykdytojas priima darbą ir iki termino pateikia rezultato maišą.
4. Užsakovas patvirtina rezultatą arba per peržiūros laiką pradeda ginčą.
5. Ginče arbitras nusprendžia, kiek wei tenka vykdytojui; likutis – užsakovui.
   Jei arbitras neatsako per 7 dienas, bet kuri šalis padalija sumą pusiau.
6. Kiekvienas gavėjas savo dalį atsiima atskiru `withdraw`.

Ginčą gali pradėti ir vykdytojas. Terminas tikrinamas pagal bloko laiką:
darbo priėmimas ir pateikimas leidžiami iki termino imtinai. Po jo užsakovas gali
susigrąžinti nebaigto darbo įmoką. Jei užsakovas nereaguoja į pateiktą rezultatą,
pasibaigus peržiūros terminui vykdytojas gali pareikalauti mokėjimo.

## 3. Būsenos

```mermaid
stateDiagram-v2
    [*] --> Funded: createJob
    Funded --> InProgress: acceptJob
    Funded --> Cancelled: cancelJob
    InProgress --> Submitted: submitWork
    InProgress --> Cancelled: refundExpiredJob
    Submitted --> Completed: approveWork / claimAfterDeadline
    Submitted --> Disputed: openDispute
    Disputed --> Resolved: resolveDispute / expireDispute
    Completed --> [*]
    Cancelled --> [*]
    Resolved --> [*]
```

`Completed`, `Cancelled` ir `Resolved` yra galutinės būsenos. Užbaigus darbą
įmoka perkeliama iš `totalLocked` į asmeninius `balances`; iš jų lėšos atsiimamos.

## 4. Paleidimas

Reikia Node.js 24 ir npm. Komandos vykdomos projekto aplanke:

```sh
npm ci
npm run compile
npm test
```

Vietinis mazgas pirmame terminale:

```sh
npm run node
```

Diegimas ir demonstracija kitame terminale:

```sh
npm run deploy:local
npm run check:local
npm run demo:local
```

| Parametras | Reikšmė |
|---|---|
| RPC / chain ID | `http://127.0.0.1:8545` / `31337` |
| Paskyros | Mazgo paskyros 0–3: užsakovas, vykdytojas, arbitras, pašalinis dalyvis. |
| Sutarties adresas ir ABI | Sukuriami `deployments/31337.json`; šį failą skaito sąsaja. |
| Atskiras ABI | `integration/TrustEscrow.abi.json`, atnaujinamas su `npm run export:abi`. |
| Įrankiai | Node.js 24, Hardhat 2.30.0, ethers 6.17.0, Solidity 0.8.28. |

Demonstracija pati įdiegia naują sutartį ir atnaujina vietinį diegimo failą.
Pradėti iš naujo: sustabdyti mazgą, paleisti jį ir pakartoti diegimą.
`npm run demo` tą patį scenarijų vykdo atskirame laikiname tinkle.
`check:local` patikrina, kad diegimo faile nurodytu adresu yra tas pats sukompiliuotas
kodas, ABI ir diegimo kvitas. [Sąsajos prijungimas](docs/integration.md).

## 5. Veiksmai ir patikra

| Veiksmas | Sutarties funkcija | Leidžiama būsena |
|---|---|---|
| Sukurti ir finansuoti | `createJob(...)` + ETH | Naujas darbas |
| Priimti / pateikti rezultatą | `acceptJob` / `submitWork` | `Funded` / `InProgress` |
| Patvirtinti rezultatą | `approveWork` | `Submitted` |
| Atšaukti | `cancelJob` | `Funded` |
| Susigrąžinti vėluojančio darbo įmoką | `refundExpiredJob` | `InProgress`, terminas pasibaigęs |
| Gauti mokėjimą nesulaukus atsakymo | `claimAfterDeadline` | `Submitted`, peržiūros terminas pasibaigęs |
| Pradėti / išspręsti ginčą | `openDispute` / `resolveDispute` | `Submitted` / `Disputed`, iki termino |
| Užbaigti neatsakytą ginčą | `expireDispute` | `Disputed`, pasibaigęs 7 dienų terminas |
| Atsiimti priskirtas lėšas | `withdraw` | Teigiamas asmeninis `balances` likutis |
| Skaityti darbus / apskaitą | `getJob`, `getJobs`, `jobCount`, `balances`, `totalLocked`, `totalWithdrawable` | Skaitymas be transakcijos |

Peržiūros laikotarpis pasirenkamas nuo 1 sekundės iki 30 dienų, darbo terminas –
ne daugiau kaip 365 dienos nuo sukūrimo. Pavadinimas: 1–120 UTF-8 baitų.
Svarbūs pokyčiai registruojami įvykiais: `JobCreated`, `JobAccepted`, `WorkSubmitted`,
`JobCompleted`, `JobCancelled`, `DisputeOpened`, `DisputeResolved`, `DisputeExpired`, `Withdrawal`.
`getJobs(offset, limit)` grąžina iki 50 darbų vienu skaitymu.

| Testų grupė | Kas tikrinama | Praėjo |
|---|---|---:|
| Paslaugos eiga | Sėkminga eiga, įvykiai, atsiėmimas, dvigubas mokėjimas, keli darbai | 4/4 |
| Atšaukimas ir grąžinimas | Atšaukimas, grąža po termino, per ankstyva grąža | 4/4 |
| Dalyvių teisės | Netinkami adresai, pašalinio asmens veiksmai, svetimos lėšos | 6/6 |
| Terminų ribos | Paskutinė leistina sekundė ir pirma sekundė po termino | 7/7 |
| Ginčų sprendimas | Paskirstymas, per didelė suma, pakartotinis sprendimas | 4/4 |
| Arbitro neveikimas | Termino riba, dalijimas pusiau, nelyginis wei, teisės | 15/15 |
| Įvestys | Sumos, pavadinimo baitai, terminų ribos, neegzistuojantys darbai | 14/14 |
| Veiksmų tvarka | Pakartotiniai ir netinkamos tvarkos veiksmai, galutinės būsenos | 12/12 |
| Teisių atskyrimas | Kiekviena rolė prieš kiekvieną veiksmą, teisės kitame darbe | 10/10 |
| Kelių darbų apskaita | Persipynę mokėjimai, suminiai kreditai, tiesioginis ETH | 6/6 |
| Darbų puslapiai | Ribos, dideli offset, pilni ir trumpi puslapiai | 7/7 |

Iš viso 89/89 (v0.1 – 25/25). Kiekvienas atmetimo testas palygina darbo laukus, apskaitą,
dalyvių kreditus ir sutarties likutį prieš ir po nesėkmingos transakcijos.

Vietinė demonstracija patikrino 0,01 ETH mokėjimą, tokios pat įmokos grąžinimą ir
pašalinio dalyvio atmetimą nekeičiant darbo bei apskaitos. Po abiejų atsiėmimų
sutarties likutis – 0 wei. Piniginės likučio patikra atskirai įskaičiuoja gas mokestį.

## 6. Gas ir skaitymas

`npm run gas` atskirame Hardhat tinkle (chain ID `31337`) įvykdo 6 scenarijus ir
31 patvirtintą transakciją. `gasUsed` imamas iš tikrų kvitų, ne iš limito.

| Funkcija | Pakeičiami duomenys | gasUsed |
|---|---|---:|
| `createJob` | Naujas darbas, dalyviai, įmoka ir terminai | 227689 |
| `acceptJob` | Darbo būsena | 51853 |
| `submitWork` | Rezultato maiša, peržiūros terminas, būsena | 82292 |
| `withdraw` | Kredito sumažinimas ir ETH pervedimas | 49892 |

Pirmojo `createJob` mokestis: `227689 × 1770651755 wei = 0,000403157927444195 ETH`;
atskirai pervesta 0,01 ETH įmoka. `eth_call` → `getJob(0)` nepakeitė bloko numerio,
nonce ir balansų. [Visos funkcijos ir paaiškinimai](docs/gas.md).

## 7. Ribos ir indėlis

Sutartis tikrina teises, būsenas, terminus ir lėšų apskaitą. Ji neįvertina darbo
kokybės; `workHash` tik susieja pateikimą su už grandinės saugomu rezultatu.
Arbitras pasirenkamas kuriant darbą, vykdytojas sutinka jį priimdamas.
Terminui pasibaigus veiksmą turi iškviesti dalyvis; sutartis pati transakcijų nesiunčia.
Arbitrui neatsakius per 7 dienas, bet kuri darbo šalis gali padalyti įmoką pusiau;
nelyginis paskutinis wei tenka užsakovui. Tai iš anksto sutarta neveikimo taisyklė.
[Terminai ir ribos](docs/rules.md).

| Dalis | Atsakomybė / būsena |
|---|---|
| Rokas Smetonis, 1 studentas | Sutartis, testai, diegimo įrankiai, ABI, gas analizė ir techniniai aprašai. |
| 2 studentas | DApp, MetaMask, sąsajos patikra ir ekranvaizdžiai; šiame etape nepateikta. |
| Viešasis testnet | Įrankiai paruošti; diegimas ir DApp scenarijus – [Sepolia patikra](docs/testnet.md). |

Šaltiniai: VU BGT 4 užduoties formuluotė (2026),
[Solidity](https://docs.soliditylang.org/en/v0.8.28/),
[Hardhat 2](https://v2.hardhat.org/hardhat-runner/docs/getting-started),
[ethers 6](https://docs.ethers.org/v6/).

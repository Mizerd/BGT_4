# BGT 4 užduotis: TrustEscrow · v0.3

Paslaugų apmokėjimas per Solidity sutartį. Užsakovas įneša ETH, vykdytojas pateikia
darbo rezultatą, o mokėjimas atlaisvinamas po patvirtinimo arba ginčo sprendimo.
Tai porinio projekto pirmo studento dalis; interneto sąsaja kuriama atskirai.

## 1. Problema ir modelis

Užsakovas nenori mokėti iš anksto, o vykdytojas – dirbti be garantijos, kad jam
bus sumokėta. Sutartis laiko įmoką, kol paaiškėja rezultatas, ir pati skaičiuoja,
kam lėšos priklauso. Nė viena šalis negali vienašališkai pasiimti visos sumos.

| Dalyvis | Teisės |
|---|---|
| Užsakovas | Sukuria ir finansuoja darbą, atšaukia nepriimtą darbą, patvirtina rezultatą. |
| Vykdytojas | Priima darbą, pateikia rezultato maišą, gali grąžinti įmoką ir atsiima savo lėšas. |
| Arbitras | Per 7 dienas paskirsto ginčo sumą tarp abiejų šalių. |

Vienu metu gali veikti keli darbai su skirtingais dalyviais. Visų trijų dalyvių
adresai turi skirtis. Lėšos skaičiuojamos sveikaisiais `wei`; mokėjimas ir jo
atsiėmimas yra atskiros transakcijos.

| Bazinis prekybos modelis | TrustEscrow |
|---|---|
| Viena prekė ir vienas užsakymas | Neribotas nepriklausomų darbų skaičius, atskira kiekvieno apskaita |
| Kurjeris tik pažymi pristatymą | Arbitras gali padalyti sumą bet kokia wei proporcija |
| Atšaukimas tik prieš patvirtinimą | Atšaukimas, vykdytojo grąžinimas, grąža po termino, mokėjimas nesulaukus peržiūros |
| Terminų nėra | Darbo, peržiūros ir ginčo terminai pagal bloko laiką, neveikiančio arbitro taisyklė |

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
    else Vykdytojas atsisako bet kuriuo nebaigtu etapu
        V->>S: refundClient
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
3. Vykdytojas priima darbą ir iki termino pateikia rezultato maišą. Jei darbo
   atlikti negali, bet kuriuo nebaigtu etapu grąžina visą įmoką užsakovui.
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
    Funded --> Cancelled: cancelJob / refundClient
    InProgress --> Submitted: submitWork
    InProgress --> Cancelled: refundExpiredJob / refundClient
    Submitted --> Completed: approveWork / claimAfterDeadline
    Submitted --> Disputed: openDispute
    Submitted --> Cancelled: refundClient
    Disputed --> Resolved: resolveDispute / expireDispute
    Disputed --> Cancelled: refundClient
    Completed --> [*]
    Cancelled --> [*]
    Resolved --> [*]
```

`Completed`, `Cancelled` ir `Resolved` yra galutinės būsenos. Užbaigus darbą
įmoka perkeliama iš `totalLocked` į asmeninius `balances`; iš jų lėšos atsiimamos.

## 4. Paleidimas

Reikia Node.js 24 ir npm; versijų palyginimui – Git ir `tar`. Projekto aplanke:

```sh
npm ci
npm test
npm run demo
npm run gas
npm run compare
```

Testai ir šie scenarijai naudoja atskirus laikinus Hardhat tinklus. Sąsajai skirtas
vietinis mazgas paleidžiamas pirmame terminale:

```sh
npm run node
```

Kitame terminale:

```sh
npm run deploy:local
npm run check:local
```

| Parametras | Reikšmė |
|---|---|
| RPC / chain ID | `http://127.0.0.1:8545` / `31337` |
| Paskyros | Mazgo paskyros 0–3: užsakovas, vykdytojas, arbitras, pašalinis dalyvis. |
| Sutarties adresas ir ABI | Sukuriami `deployments/31337.json`; šį failą skaito sąsaja. |
| Atskiras ABI | `integration/TrustEscrow.abi.json`, atnaujinamas su `npm run export:abi`. |
| Patikrinti įrankiai | Node.js 24, Hardhat 2.30.0, ethers 6.17.0, Solidity 0.8.28. |

`check:local` patikrina, kad diegimo faile nurodytu adresu yra tas pats sukompiliuotas
kodas, ABI, šaltinio maiša ir diegimo kvitas. `npm run demo:local` demonstruoja eigą
veikiančiame mazge: diegia naują sutartį ir perrašo vietinį diegimo failą.
Pradėti iš naujo: sustabdyti mazgą, paleisti jį ir pakartoti diegimą.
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
Svarbūs pokyčiai registruojami įvykiais: `JobCreated`, `JobAccepted`, `WorkSubmitted`,
`JobCompleted`, `JobCancelled`, `ClientRefunded`, `DisputeOpened`, `DisputeResolved`,
`DisputeExpired`, `Withdrawal`. `getJobs(offset, limit)` grąžina iki 50 darbų.
Tikslūs argumentai, įvykiai ir klaidos – [sąsajos apraše](docs/integration.md).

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
| Vykdytojo grąžinimas | Visos nebaigtos būsenos, teisės, galutinės būsenos, kiti darbai | 10/10 |
| Saugomų laukų ribos | 96 bitų suma, ilgiausi terminai, tikslūs laukai | 3/3 |
| Gavėjo elgsena ir priverstinis ETH | Atmestas ETH, pakartotinis `withdraw`, atgaliniai kvietimai | 9/9 |
| Diegimo duomenų patikra | Grandinė, adresas, kodas, ABI, kvitas, šaltinio maiša | 10/10 |

Iš viso 121/121. Kiekvienas atmetimo testas palygina darbo laukus, apskaitą,
dalyvių kreditus ir sutarties likutį prieš ir po nesėkmingos transakcijos.
Vietinė demonstracija patikrino mokėjimą, atšaukimą, vykdytojo grąžinimą ir
pašalinio dalyvio atmetimą; po atsiėmimų sutarties likutis – 0 wei.

## 6. Gas ir skaitymas

`npm run gas` atskirame Hardhat tinkle (chain ID `31337`, kodas `137c9f2`) įvykdo
7 scenarijus ir 35 patvirtintas transakcijas. `gasUsed` imamas iš tikrų kvitų.

| Funkcija | Pakeičiami duomenys | v0.2 | v0.3 |
|---|---|---:|---:|
| `createJob` | Naujas darbas, dalyviai, įmoka ir terminai | 227689 | 161561 |
| `acceptJob` | Darbo būsena | 51853 | 32833 |
| `submitWork` | Rezultato maiša, peržiūros terminas, būsena | 82292 | 56349 |
| `resolveDispute` | Du kreditai pagal arbitro sprendimą | 109260 | 105578 |
| `withdraw` | Kredito sumažinimas ir ETH pervedimas | 49892 | 49892 |

Darbo sukūrimas brangiausias, nes įrašo daugiausia naujų saugyklos lizdų;
v0.3 juos supakavo iš 7 į 4. `withdraw` darbo duomenų neliečia, todėl nepasikeitė.
Pirmojo v0.3 `createJob` mokestis (`gasUsed × effectiveGasPrice`):
`161561 × 1771079167 = 286137321299687 wei`, arba **0,000286137321299687 ETH**.
Atskirai į sutartį pervesta **0,01 ETH** įmoka.

`eth_call` → `getJob(0)` nesukūrė transakcijos ir nepaėmė tinklo mokesčio, nors
mazgas vykdė skaičiavimą: prieš ir po kvietimo sutapo bloko numeris, nonce, balansai
ir darbo duomenys. [Visos funkcijos ir paaiškinimai](docs/gas.md).

## 7. Versijos ir v0.3 peržiūra

| Šaka | Turinys | Testai |
|---|---|---:|
| `V0.1-Blockchain` | Modelis, diagramos, sutartis, vietinis diegimas ir demonstracija | 25/25 |
| `V0.2-Blockchain` | Arbitro neveikimo taisyklė, puslapiai, testai, diegimo patikra, ABI, gas | 89/89 |
| `V0.3-Blockchain` | Peržiūros pakeitimai, palyginimas su v0.2 ir dokumentacija | 121/121 |

v0.3 peržiūrėjo užfiksuotą v0.2 (DI įrankis ir sprendimai – [peržiūros apraše](docs/review.md)).
Priimta: vykdytojo `refundClient`, supakuota darbo saugykla, gavėjų elgsenos testai ir
`sourceHash` patikra. Atmesti keturi pasiūlymai su pagrindimu.

| Tas pats 121 testų rinkinys | v0.2 | v0.3 |
|---|---:|---:|
| Praėjo | 109 | 121 |
| Iš jų v0.2 laikų testai | 89/89 | 89/89 |

v0.2 nepraeina 10 grąžinimo testų (funkcijos nėra), naujos 96 bitų ribos ir
`sourceHash` patikros. Taisyklės ir apskaita nepasikeitė, pablogėjimų nenustatyta.
[Palyginimo atkūrimas](docs/validation.md) · [Rezultatai](reports/reference/comparison.json).

## 8. Ribos ir indėlis

Sutartis tikrina teises, būsenas, terminus ir lėšų apskaitą. Ji neįvertina darbo
kokybės; `workHash` tik susieja pateikimą su už grandinės saugomu rezultatu.
Arbitras pasirenkamas kuriant darbą, vykdytojas sutinka jį priimdamas.
Terminui pasibaigus veiksmą turi iškviesti dalyvis; sutartis pati transakcijų nesiunčia.
Arbitrui neatsakius per 7 dienas, bet kuri darbo šalis gali padalyti įmoką pusiau;
nelyginis paskutinis wei tenka užsakovui. [Terminai ir ribos](docs/rules.md) ·
[Sutarties patikra](docs/security.md). Testai patikrina aprašytus scenarijus, bet
neįrodo visų galimų klaidų nebuvimo.

| Dalis | Atsakomybė / būsena |
|---|---|
| Rokas Smetonis, 1 studentas | Sutartis, testai, diegimo įrankiai, ABI, gas analizė, peržiūra ir techniniai aprašai. |
| 2 studentas | DApp, MetaMask, sąsajos patikra ir ekranvaizdžiai. |
| Sepolia | Įrankiai paruošti; viešas diegimas ir DApp scenarijus – [Sepolia patikra](docs/testnet.md). |

Šaltiniai: VU BGT 4 užduoties formuluotė (2026),
[Solidity](https://docs.soliditylang.org/en/v0.8.28/),
[Hardhat 2](https://v2.hardhat.org/hardhat-runner/docs/getting-started),
[ethers 6](https://docs.ethers.org/v6/).

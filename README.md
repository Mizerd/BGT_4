# BGT 4 užduotis – TrustEscrow · v0.1

Paslaugų apmokėjimas per Solidity sutartį. Užsakovas įneša ETH, vykdytojas pateikia
darbo rezultatą, o mokėjimas atlaisvinamas po patvirtinimo arba ginčo sprendimo.
Ši versija apima pirmo studento projekto dalį.

## 1. Problema ir modelis

Užsakovas nenori mokėti iš anksto, o vykdytojas – dirbti be garantijos, kad jam
bus sumokėta. Sutartis laiko įmoką ir pagal darbo būseną bei terminus nustato,
kam priklauso lėšos.

| Dalyvis | Teisės |
|---|---|
| Užsakovas | Sukuria ir finansuoja darbą, gali atšaukti nepriimtą darbą, patvirtinti rezultatą, pradėti ginčą ir atsiimti grąžinamą įmoką. |
| Vykdytojas | Priima darbą, pateikia rezultato maišą, gali pradėti ginčą ir atsiimti atlygį. |
| Arbitras | Paskirsto ginčo sumą tarp abiejų šalių. |

Kiekvieno darbo apskaita atskira, o trijų jo dalyvių adresai turi skirtis.
Lėšos skaičiuojamos sveikaisiais `wei` ir atsiimamos atskira transakcija.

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
            A->>S: resolveDispute
            U->>S: withdraw, jei skirta grąža
        end
        V->>S: withdraw
        S-->>V: Skirta mokėjimo dalis
    end
```

Darbo priėmimo ir pateikimo terminas tikrinamas pagal bloko laiką. Paskutinė
termino sekundė įskaičiuojama.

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
    Disputed --> Resolved: resolveDispute
    Completed --> [*]
    Cancelled --> [*]
    Resolved --> [*]
```

`Completed`, `Cancelled` ir `Resolved` yra galutinės būsenos. Užbaigus darbą
įmoka perkeliama iš `totalLocked` į asmeninius `balances`; iš jų lėšos atsiimamos.

## 4. Paleidimas

Reikia Node.js 24 ir npm. Diegimas v0.1 palaikomas tik vietiniame tinkle.
Sepolia diegimas numatytas vėlesniame etape.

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
npm run demo:local
```

| Parametras | Reikšmė |
|---|---|
| RPC / chain ID | `http://127.0.0.1:8545` / `31337` |
| Paskyros | Mazgo paskyros 0–3 atitinka užsakovą, vykdytoją, arbitrą ir pašalinį dalyvį. |
| Sutarties adresas ir ABI | Įrašomi į `deployments/31337.json` būsimai sąsajai. |
| Įrankiai | Node.js 24, Hardhat 2.30.0, ethers 6.17.0, Solidity 0.8.28. |

Demonstracija įdiegia naują sutartį ir atnaujina vietinį diegimo failą.
`npm run demo` tą patį scenarijų vykdo atskirame laikiname tinkle.

## 5. Veiksmai ir patikra

| Veiksmas | Sutarties funkcija | Leidžiama būsena |
|---|---|---|
| Sukurti ir finansuoti | `createJob(...)` + ETH | Naujas darbas |
| Priimti / pateikti rezultatą | `acceptJob` / `submitWork` | `Funded` / `InProgress` |
| Patvirtinti rezultatą | `approveWork` | `Submitted` |
| Atšaukti | `cancelJob` | `Funded` |
| Susigrąžinti vėluojančio darbo įmoką | `refundExpiredJob` | `InProgress`, terminas pasibaigęs |
| Gauti mokėjimą nesulaukus atsakymo | `claimAfterDeadline` | `Submitted`, peržiūros terminas pasibaigęs |
| Pradėti / išspręsti ginčą | `openDispute` / `resolveDispute` | `Submitted` / `Disputed` |
| Atsiimti priskirtas lėšas | `withdraw` | Teigiamas asmeninis `balances` likutis |
| Skaityti darbą / apskaitą | `getJob`, `jobCount`, `balances`, `totalLocked`, `totalWithdrawable` | Skaitymas be transakcijos |

Peržiūra trunka nuo sekundės iki 30 dienų, pateikimo terminas gali būti iki 365
dienų nuo sukūrimo, o pavadinimą sudaro 1–120 UTF-8 baitų.

| Testų grupė | Kas tikrinama | Praėjo |
|---|---|---:|
| Paslaugos eiga | Sėkminga eiga, įvykiai, atsiėmimas, dvigubas mokėjimas, keli darbai | 4/4 |
| Atšaukimas ir grąžinimas | Atšaukimas, grąža po termino, per ankstyva grąža | 4/4 |
| Dalyvių teisės | Netinkami adresai, pašalinio asmens veiksmai, svetimos lėšos | 6/6 |
| Terminų ribos | Paskutinė leistina sekundė ir pirma sekundė po termino | 7/7 |
| Ginčų sprendimas | Paskirstymas, per didelė suma, pakartotinis sprendimas | 4/4 |

Iš viso praėjo 25 testai. Vietinė demonstracija patikrina pašalinio dalyvio
atmetimą, 0,01 ETH išmokėjimą ir tokios pat įmokos grąžinimą. Tikrinant piniginių
likučius įskaičiuojamas transakcijos mokestis. Galutinis sutarties likutis – 0 wei.

## 6. Ribos ir indėlis

`workHash` susieja pateikimą su už grandinės saugomu rezultatu. Darbo kokybę
vertina dalyviai. Pasibaigus terminui veiksmą turi iškviesti dalyvis.
Arbitras gali išspręsti ginčą ir po užfiksuoto 7 dienų termino.
Kol arbitras nepriima sprendimo, ginčo lėšos lieka sutartyje.

| Dalis | Atsakomybė / būsena |
|---|---|
| Rokas Smetonis, 1 studentas | Sutartis, automatiniai testai, vietinis diegimas ir techninės instrukcijos. |
| 2 studentas | DApp, MetaMask, sąsajos patikra ir ekranvaizdžiai vėlesniame etape. |

Šaltiniai: VU BGT 4 užduoties formuluotė (2026),
[Solidity](https://docs.soliditylang.org/en/v0.8.28/),
[Hardhat 2](https://v2.hardhat.org/hardhat-runner/docs/getting-started),
[ethers 6](https://docs.ethers.org/v6/).

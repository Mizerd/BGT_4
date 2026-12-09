# BGT 4 užduotis – TrustEscrow · v0.3

Paslaugų apmokėjimas per Solidity sutartį. Užsakovas įneša ETH, vykdytojas pateikia
darbo rezultatą, o mokėjimas atlaisvinamas po patvirtinimo arba ginčo sprendimo.
Tai porinio projekto pirmo studento dalis; interneto sąsaja kuriama atskirai.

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

### 2.1. Sukūrimas ir priėmimas (`Funded`)

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    U->>S: createJob + ETH
    Note over S: Funded
    alt Užsakovas atšaukia nepriimtą darbą
        U->>S: cancelJob
        Note over S: Cancelled – visa įmoka užsakovui (2.5)
    else Vykdytojas atsisako
        V->>S: refundClient
        Note over S: Cancelled – visa įmoka užsakovui (2.5)
    else Vykdytojas priima iki darbo termino
        V->>S: acceptJob
        Note over S: InProgress – tęsiama 2.2
    end
```

### 2.2. Vykdymas (`InProgress`)

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    Note over S: InProgress
    alt Vykdytojas pateikia rezultatą iki darbo termino
        V->>S: submitWork(workHash)
        Note over S: Submitted – tęsiama 2.3
    else Darbo terminas praėjo, rezultatas nepateiktas
        U->>S: refundExpiredJob
        Note over S: Cancelled – visa įmoka užsakovui (2.5)
    else Vykdytojas atsisako
        V->>S: refundClient
        Note over S: Cancelled – visa įmoka užsakovui (2.5)
    end
```

### 2.3. Peržiūra (`Submitted`)

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    Note over S: Submitted, prasideda peržiūros terminas
    alt Užsakovas patvirtina rezultatą
        U->>S: approveWork
        Note over S: Completed – visa suma vykdytojui (2.5)
    else Peržiūros terminas praėjo be atsakymo
        V->>S: claimAfterDeadline
        Note over S: Completed – visa suma vykdytojui (2.5)
    else Vykdytojas atsisako
        V->>S: refundClient
        Note over S: Cancelled – visa įmoka užsakovui (2.5)
    else Ginčas per peržiūros terminą (užsakovas arba vykdytojas)
        U->>S: openDispute
        Note over S: Disputed – tęsiama 2.4
    end
```

### 2.4. Ginčas (`Disputed`)

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    actor A as Arbitras
    Note over S: Disputed, arbitrui skiriamos 7 dienos
    alt Arbitras sprendžia per 7 dienas
        A->>S: resolveDispute(freelancerAmount)
        Note over S: Resolved – freelancerAmount vykdytojui, likutis užsakovui (2.5)
    else Arbitras neatsako 7 dienas (kviečia užsakovas arba vykdytojas)
        U->>S: expireDispute
        Note over S: Resolved – suma dalijama pusiau, nelyginis wei užsakovui (2.5)
    else Vykdytojas atsisako
        V->>S: refundClient
        Note over S: Cancelled – visa įmoka užsakovui (2.5)
    end
```

### 2.5. Lėšų atsiėmimas

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    Note over S: Completed, Cancelled arba Resolved – dalys įrašytos į balances
    opt Užsakovui skirta grąža
        U->>S: withdraw
        S-->>U: Grąžinamos lėšos
    end
    opt Vykdytojui skirta mokėjimo dalis
        V->>S: withdraw
        S-->>V: Skirta mokėjimo dalis
    end
```

`withdraw` išmoka visą kvietėjo `balances` likutį iš visų jo darbų. Arbitras lėšų negauna.

Darbo priėmimo ir pateikimo terminas tikrinamas pagal bloko laiką. Paskutinė
termino sekundė įskaičiuojama. Vykdytojas bet kuriuo nebaigtu etapu gali grąžinti
visą įmoką užsakovui (`refundClient`). Jei arbitras neatsako per 7 dienas, bet kuri
darbo šalis gali padalyti ginčo sumą pusiau.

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
| Diegimo duomenys | Patikra, demonstracija neperrašo failo, ZIP kopija | 13/13 |

Iš viso 125/125. Kiekvienas atmetimo testas palygina darbo laukus, apskaitą,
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

## 7. Versijos ir peržiūra

| Versija | Turinys | Testai |
|---|---|---:|
| v0.1 (žyma `V0.1-Blockchain`) | Modelis, diagramos, sutartis, vietinis diegimas ir demonstracija | 25/25 |
| v0.2 (`061d110`) | Arbitro neveikimo taisyklė, puslapiai, testai, diegimo patikra, ABI, gas | 89/89 |
| v0.3 (`137c9f2`) | DI peržiūros pakeitimai, palyginimas su v0.2 | 121/121 |
| Pateikimas (`4f79ca4`) | Skaitomumas, diegimo duomenų apsauga, atnaujinti matavimai | 125/125 |

Tas pats 125 testų rinkinys: v0.2 – 109/125, pateikiama versija – 125/125.
v0.2 nepraeina 13 testų dėl tikrų elgsenos skirtumų (`refundClient`, 96 bitų riba,
supakuota saugykla, `sourceHash` patikra) ir 3 diegimo įrankių testų, kurių sąsajos
v0.2 neturėjo. Taisyklės ir apskaita nepasikeitė.
[Peržiūra](docs/review.md) · [Palyginimas](docs/validation.md) · [Rezultatai](reports/reference/comparison.json).

## 8. Ribos ir indėlis

`workHash` susieja pateikimą su už grandinės saugomu rezultatu. Darbo kokybę
vertina dalyviai. Pasibaigus terminui veiksmą turi iškviesti dalyvis.
Arbitrui neatsakius per 7 dienas, bet kuri darbo šalis gali padalyti įmoką pusiau;
nelyginis paskutinis wei tenka užsakovui. [Terminai ir ribos](docs/rules.md) ·
[Sutarties patikra](docs/security.md). Testai patikrina aprašytus scenarijus, bet
neįrodo visų galimų klaidų nebuvimo.

| Dalis | Atsakomybė / būsena |
|---|---|
| Rokas Smetonis, 1 studentas | Sutartis, testai, diegimo įrankiai, ABI, gas analizė, peržiūra ir techniniai aprašai. Atlikta. |
| 2 studentas | DApp, MetaMask, sąsajos patikra ir ekranvaizdžiai. `main` šakoje dar nėra. |
| Sepolia diegimas | Atlikta: [`0xfC032df69A7EAAA547a002713216ac7700Aa2F60`](https://sepolia.etherscan.io/address/0xfC032df69A7EAAA547a002713216ac7700Aa2F60), [diegimo transakcija](https://sepolia.etherscan.io/tx/0x65a4e2391b2e6870ad77846f7d4e2f84734881f93e134ff69a3333bd8a236da3), kodas `c2fbb75`. |
| Sepolia DApp scenarijus | MetaMask demonstracija dar neatlikta – [Sepolia patikra](docs/testnet.md). |

Šaltiniai: VU BGT 4 užduoties formuluotė (2026),
[Solidity](https://docs.soliditylang.org/en/v0.8.28/),
[Hardhat 2](https://v2.hardhat.org/hardhat-runner/docs/getting-started),
[ethers 6](https://docs.ethers.org/v6/).

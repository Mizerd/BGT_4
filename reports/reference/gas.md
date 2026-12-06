# Vietinio gas matavimo rezultatai

Kodo commit: `c6bd464665e8d1dbc332a09e95a9d425b17a051c`. Tinklas: Hardhat, chain ID 31337.
Solidity 0.8.28+commit.7893614a.Emscripten.clang, optimizer 200, EVM cancun.

Pirmas kiekvienos funkcijos patvirtintas kvietimas; visi kvitai ir pakartotinių kvietimų ribos pateikti gas.json.

| Funkcija | Pakeičiami duomenys | gasUsed |
|---|---|---:|
| `createJob` | Sukuria darbą, įrašo dalyvius, sumą ir terminus. | 227691 |
| `acceptJob` | Pakeičia darbo būseną į InProgress. | 51853 |
| `submitWork` | Įrašo rezultato maišą, peržiūros terminą ir būseną. | 82292 |
| `approveWork` | Atlaisvina įmoką ir priskiria vykdytojo balansui. | 85185 |
| `cancelJob` | Atšaukia darbą ir priskiria grąžą užsakovui. | 102173 |
| `refundExpiredJob` | Atšaukia pavėluotą darbą ir priskiria grąžą. | 87201 |
| `claimAfterDeadline` | Užbaigia neperžiūrėtą darbą ir priskiria atlygį. | 87396 |
| `openDispute` | Pakeičia būseną ir įrašo ginčo terminą. | 57322 |
| `resolveDispute` | Užbaigia ginčą ir padalija įmoką dviem balansams. | 109281 |
| `expireDispute` | Užbaigia neatsakytą ginčą ir padalija įmoką pusiau. | 107723 |
| `withdraw` | Sumažina balansą ir perveda ETH gavėjui. | 49892 |

Pirmojo createJob mokestis: 227691 × 1770658799 wei = 403163072603109 wei (0.000403163072603109 ETH).
Atskirai į sutartį pervesta 10000000000000000 wei (0.01 ETH).

eth_call → getJob(0): būsena 3, pradinė įmoka 10000000000000000 wei.
Prieš ir po kvietimo sutampa blokas, paskyros nonce, piniginės balansas, darbo duomenys ir apskaita.
Kvietimas nesukūrė transakcijos ir nepaėmė tinklo transakcijos mokesčio; skaičiavimą atliko vietinis mazgas.

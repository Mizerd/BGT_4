# Vietinio gas matavimo rezultatai

Kodo commit: `137c9f22a0eebc34c7e4847bf22f643d7e34e739`. Tinklas: Hardhat, chain ID 31337.
Solidity 0.8.28+commit.7893614a.Emscripten.clang, optimizer 200, EVM cancun.

Pirmas kiekvienos funkcijos patvirtintas kvietimas; visi kvitai ir pakartotinių kvietimų ribos pateikti gas.json.

| Funkcija | Pakeičiami duomenys | gasUsed |
|---|---|---:|
| `createJob` | Sukuria darbą, įrašo dalyvius, sumą ir terminus. | 161561 |
| `acceptJob` | Pakeičia darbo būseną į InProgress. | 32833 |
| `submitWork` | Įrašo rezultato maišą, peržiūros terminą ir būseną. | 56349 |
| `approveWork` | Atlaisvina įmoką ir priskiria vykdytojo balansui. | 83464 |
| `cancelJob` | Atšaukia darbą ir priskiria grąžą užsakovui. | 83308 |
| `refundClient` | Vykdytojas atsisako darbo ir priskiria grąžą užsakovui. | 83294 |
| `refundExpiredJob` | Atšaukia pavėluotą darbą ir priskiria grąžą. | 83487 |
| `claimAfterDeadline` | Užbaigia neperžiūrėtą darbą ir priskiria atlygį. | 83710 |
| `openDispute` | Pakeičia būseną ir įrašo ginčo terminą. | 55431 |
| `resolveDispute` | Užbaigia ginčą ir padalija įmoką dviem balansams. | 105578 |
| `expireDispute` | Užbaigia neatsakytą ginčą ir padalija įmoką pusiau. | 106080 |
| `withdraw` | Sumažina balansą ir perveda ETH gavėjui. | 49892 |

Pirmojo createJob mokestis: 161561 × 1771079167 wei = 286137321299687 wei (0.000286137321299687 ETH).
Atskirai į sutartį pervesta 10000000000000000 wei (0.01 ETH).

eth_call → getJob(0): būsena 3, pradinė įmoka 10000000000000000 wei.
Prieš ir po kvietimo sutampa blokas, paskyros nonce, piniginės balansas, darbo duomenys ir apskaita.
Kvietimas nesukūrė transakcijos ir nepaėmė tinklo transakcijos mokesčio; skaičiavimą atliko vietinis mazgas.

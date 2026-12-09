# Sutarties prijungimas prie DApp

## 1. Adresas ir ABI

Po vietinio diegimo sąsajai perduodamas `deployments/31337.json`, po Sepolia
diegimo – `deployments/11155111.json`. Failas turi adresą, ABI, tinklą, diegimo
transakciją, kodo maišą ir šaltinio commit. `sourceDirty: true` reiškia, kad
diegimo metu buvo neįrašytų sekamų failų pakeitimų, o `sourceCommit: "unknown"` –
kad vietinis diegimas vykdytas ne Git kopijoje. Failus rašo tik `deploy:local` ir
`deploy:sepolia`; demonstracijos ir testai jų nekeičia.

```sh
npx hardhat run scripts/export-abi.js
npx hardhat run scripts/check-deployment.js --network localhost
```

Pirmoji komanda be diegimo atnaujina ABI masyvą
`integration/TrustEscrow.abi.json`. Antroji tikrina tinklą, adresą, vykdomą kodą,
ABI ir patvirtintą diegimo kvitą. Pakeitus sutartį arba perkūrus vietinį mazgą,
pakartoti diegimą ir atnaujinti sąsajos failą. JSON negalima laikyti veikiančio
diegimo įrodymu nepatikrinus grandinės.

Vietinis RPC: `http://127.0.0.1:8545`, chain ID `31337`. Sepolia: `11155111`.
Piniginėje pasirinktas tinklas turi sutapti su failo `chainId`. Prieš įjungiant
veiksmus reikia patikrinti, kad adresu yra kodas ir jo `keccak256` sutampa su
`runtimeCodeHash`. Vietinės `participants` paskyros yra demonstracijos pavyzdys;
teisės kiekvienam darbui nustatomos pagal jo tris adresus. Diegėjas neturi
administratoriaus teisių. Sepolia faile `participants` paliekamas tuščias.

## 2. Būsenos ir duomenys

| Skaičius | Būsena | Reikšmė |
|---:|---|---|
| 0 | `Funded` | Įmoka gauta, vykdytojas dar nepriėmė. |
| 1 | `InProgress` | Darbas priimtas. |
| 2 | `Submitted` | Rezultatas pateiktas peržiūrai. |
| 3 | `Completed` | Atlygis priskirtas vykdytojui. |
| 4 | `Cancelled` | Įmoka priskirta užsakovui. |
| 5 | `Disputed` | Laukiama arbitro sprendimo. |
| 6 | `Resolved` | Ginčo suma paskirstyta. |

`getJob(id)` grąžina `client`, `freelancer`, `arbitrator`, `amount`,
`deliveryDeadline`, `reviewPeriod`, `reviewDeadline`, `disputeDeadline`,
`title`, `workHash`, `state`. Darbų ID prasideda nuo 0. `amount` lieka pradine
įmoka ir po užbaigimo; atsiimamą sumą rodo `balances(address)`.

`getJobs(offset, limit)` grąžina iki 50 darbų. `limit` turi būti 1–50;
eilutės ID yra `offset + indeksas`. Pasiekus `jobCount()` grąžinamas tuščias
masyvas. Piniginės adresui priklausančius darbus sąsaja atrenka pagal dalyvių
laukus. `totalLocked()` ir `totalWithdrawable()` apima visų darbų apskaitą.

Sumas laikyti `bigint` / dešimtainiu tekstu; į wei versti su `parseEther`, rodyti
su `formatEther`. ETH sumų neversti į JavaScript `Number`. Terminai – Unix
sekundės, ne milisekundės; teisių laiko riba remiasi naujausio bloko laiku.

## 3. Veiksmų sutartis

| Mygtukas / paskirtis | Funkcija ir argumentai | Kas ir kada |
|---|---|---|
| Sukurti darbą | `createJob(freelancer, arbitrator, title, deliveryDeadline, reviewPeriod)` + `{value}` | Užsakovas; visi trys adresai skirtingi ir nenuliniai, `value > 0`. |
| Priimti | `acceptJob(id)` | Vykdytojas; `Funded`, iki darbo termino imtinai. |
| Pateikti | `submitWork(id, workHash)` | Vykdytojas; `InProgress`, iki termino imtinai. |
| Patvirtinti | `approveWork(id)` | Užsakovas; `Submitted`. |
| Atšaukti | `cancelJob(id)` | Užsakovas; `Funded`. |
| Grąžinti įmoką užsakovui | `refundClient(id)` | Vykdytojas; `Funded`, `InProgress`, `Submitted` arba `Disputed`, be termino ribos. |
| Grąžinti įmoką | `refundExpiredJob(id)` | Užsakovas; `InProgress`, po darbo termino. |
| Gauti atlygį po peržiūros | `claimAfterDeadline(id)` | Vykdytojas; `Submitted`, po peržiūros termino. |
| Pradėti ginčą | `openDispute(id)` | Bet kuri darbo šalis; `Submitted`, iki peržiūros termino imtinai. |
| Spręsti ginčą | `resolveDispute(id, freelancerAmount)` | Arbitras; `Disputed`, iki 7 dienų ginčo termino imtinai. |
| Užbaigti neatsakytą ginčą | `expireDispute(id)` | Užsakovas arba vykdytojas; `Disputed`, po ginčo termino. |
| Atsiimti lėšas | `withdraw()` | Paskyra su teigiamu `balances`; atsiima visą savo sukauptą sumą. |

`value`: 1 – `2^96 − 1` wei. `title`: 1–120 UTF-8 baitų. `deliveryDeadline`: ateityje, iki 365 dienų.
`reviewPeriod`: 1–2 592 000 sekundžių. `workHash`: nenuliniai 32 baitai;
pats failas grandinėje nesaugomas. `freelancerAmount` yra wei suma nuo 0 iki
`amount`; likutis skiriamas užsakovui. Laiko išsekimo atveju suma dalijama
pusiau, nelyginis paskutinis wei tenka užsakovui. [Taisyklės](rules.md).

`createJob` transakcija grąžina transakcijos objektą; naują ID imti iš patvirtinto
`JobCreated` įvykio. Po kiekvieno `tx.wait()` iš naujo perskaityti darbą ir
balansus. Vien būsenos užbaigimas ETH į piniginę neperveda – reikia `withdraw`.
Pakeitus paskyrą ar tinklą, atnaujinti signer ir duomenis; ankstesnio veiksmo
rezultato nepriskirti jau kitai paskyrai.

## 4. Įvykiai ir klaidos

| Įvykis | Argumentai eilės tvarka |
|---|---|
| `JobCreated` | `jobId`, `client`, `freelancer`, `arbitrator`, `amount`, `deliveryDeadline`, `reviewPeriod`, `title` |
| `JobAccepted` | `jobId`, `freelancer` |
| `WorkSubmitted` | `jobId`, `freelancer`, `workHash`, `reviewDeadline` |
| `JobCompleted` | `jobId`, `freelancer`, `amount` |
| `JobCancelled` | `jobId`, `client`, `amount` |
| `ClientRefunded` | `jobId`, `freelancer`, `amount` |
| `DisputeOpened` | `jobId`, `openedBy`, `disputeDeadline` |
| `DisputeResolved` | `jobId`, `freelancerAmount`, `clientAmount` |
| `DisputeExpired` | `jobId`, `caller`, `freelancerAmount`, `clientAmount` |
| `Withdrawal` | `account`, `amount` |

Įvykių tipai ir indeksuoti laukai pateikti eksportuotame ABI. `DisputeExpired`
yra atskiras įvykis; jam `DisputeResolved` papildomai nesiunčiamas.

| Klaida | Pranešimo paskirtis |
|---|---|
| `JobNotFound`, `InvalidPageSize` | Darbas nerastas arba netinkamas puslapio dydis. |
| `InvalidParticipants`, `InvalidTitle`, `InvalidAmount` | Patikrinti dalyvius, pavadinimą arba įmoką (0 arba daugiau nei `2^96 − 1` wei). |
| `InvalidDeadline`, `InvalidReviewPeriod` | Patikrinti termino ir peržiūros sekundes. |
| `Unauthorized`, `InvalidState` | Paskyra neturi teisių arba darbas jau kitoje būsenoje. |
| `DeadlinePassed`, `DeadlineNotReached` | Veiksmo terminas baigėsi arba dar nepasibaigė. |
| `InvalidWorkHash`, `InvalidAllocation` | Netinkama rezultato maiša arba paskirstymo suma. |
| `NothingToWithdraw`, `TransferFailed`, `ReentrantCall` | Nėra lėšų, gavėjas atmetė ETH arba kartojamas atsiėmimas jo vykdymo metu. |

Tai Solidity custom errors be argumentų. ABI leidžia iškoduoti `revert` duomenis.
Atskirai apdoroti piniginės atsisakymą, netinkamą tinklą ir RPC klaidą. Neatmesti
nežinomos klaidos kaip sėkmės. Šiame pakete GUI ir MetaMask patikra neatlikta.

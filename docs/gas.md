# Transakcijos ir gas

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
| Kodo commit | `4f79ca4` (pateikiama versija), palyginimui – v0.2 `061d110` |
| Kompiliatorius | Solidity `0.8.28`, optimizer 200, EVM Cancun |
| Pradinis bloko laikas | `2026-01-01T00:00:00Z`; tolesni laikai nustatyti scenarijuje |
| Darbai | 7 darbai, kiekvieno įmoka 0,01 ETH |
| Terminai | Pateikimas per 86 400 s, peržiūra 3 600 s, ginčas 7 dienos |
| Mokesčio ribos | `maxFeePerGas` 3 gwei, `maxPriorityFeePerGas` 1 gwei |

Patikrinami mokėjimas, atšaukimas, arbitro sprendimas, trys neveikimo keliai ir
vykdytojo grąžinimas. Po kiekvieno scenarijaus gavėjai atsiima lėšas. Visos 35
transakcijos patvirtintos; galutinis sutarties likutis, rezervas ir atsiimamos
lėšos lygūs 0. JSON nurodo tikslų kodo commit, šaltinio ir scenarijaus failų
maišas, kompiliavimo nustatymus bei visas įvestis.

## 2. Išmatuotos sąnaudos

Lentelėje – pirmas kiekvienos funkcijos kvietimas. `gasUsed` paimtas iš
patvirtinto `eth_getTransactionReceipt`, ne iš limito ar įverčio. v0.2 stulpelis
gautas tuo pačiu scenarijumi su v0.2 sutartimi (`061d110`, žr. [palyginimą](validation.md)).

| Funkcija | Pakeičiami duomenys | v0.2 | v0.3 | Pokytis |
|---|---|---:|---:|---:|
| `createJob` | Naujas darbas, dalyviai, įmoka, terminai | 227689 | 161563 | −66126 |
| `acceptJob` | Darbo būsena | 51853 | 32833 | −19020 |
| `submitWork` | Rezultato maiša, peržiūros terminas, būsena | 82292 | 56349 | −25943 |
| `approveWork` | Užbaigimas ir vykdytojo kreditas | 85164 | 83485 | −1679 |
| `cancelJob` | Atšaukimas ir užsakovo kreditas | 102152 | 83329 | −18823 |
| `refundClient` | Vykdytojo atsisakymas ir užsakovo kreditas | – | 83315 | nauja |
| `refundExpiredJob` | Pavėluoto darbo grąža | 87180 | 83508 | −3672 |
| `claimAfterDeadline` | Mokėjimas pasibaigus peržiūrai | 87375 | 83731 | −3644 |
| `openDispute` | Ginčo būsena ir terminas | 57322 | 55431 | −1891 |
| `resolveDispute` | Du kreditai pagal arbitro paskirstymą | 109260 | 105599 | −3661 |
| `expireDispute` | Du kreditai pagal neveikimo taisyklę | 107702 | 106101 | −1601 |
| `withdraw` | Kredito sumažinimas ir ETH pervedimas | 49892 | 49892 | 0 |

## 3. Kodėl kainos skiriasi

### Saugyklos išdėstymas

Lizdų skaičius paimtas iš kompiliatoriaus `storageLayout` (solc 0.8.28), o
užpildyti lizdai patikrinti `eth_getStorageAt` teste (`test/storage.test.js`).
Skiriami **užimami** lizdai (kiek vietos darbui skirta) ir **užpildomi**
lizdai (kiek iš jų `createJob` pakeičia iš nulio).

| Versija | Užimami lizdai | `createJob` užpildo |
|---|---|---|
| v0.2 `Job` | 11: kiekvienas laukas atskirai (352 baitai) | 7: trys adresai, suma, terminas, peržiūros trukmė, pavadinimas |
| v0.3 `StoredJob` | 6: 5 fiksuoti (0–4) ir pavadinimo lizdas (5), iš viso 192 baitai | 4: lizdai 0, 1, 2 ir pavadinimo |

| Lizdas | v0.3 laukai | Užpildo |
|---|---|---|
| 0 | `client`, `deliveryDeadline` (`uint64`), `reviewPeriod` (`uint32`) | `createJob` |
| 1 | `freelancer`, `reviewDeadline` (`uint64`), `state` | `createJob`; terminą ir būseną keičia vėliau |
| 2 | `arbitrator`, `amount` (`uint96`) | `createJob` |
| 3 | `disputeDeadline` (`uint64`) | `openDispute` |
| 4 | `workHash` | `submitWork` |
| 5 | `title` | `createJob` |

Pavadinimas iki 31 baito telpa 5 lizde. Ilgesnis užima papildomus duomenų lizdus:
120 baitų pavadinimas – dar 4 lizdus. Matavimuose naudojamas 16 baitų pavadinimas.

Brangiausia operacija – naujo saugyklos lizdo įrašymas (nulis → ne nulis, apie
22 100 gas su pirmu skaitymu). Pakeisti jau užpildytą lizdą kainuoja apie 2 900 gas.

- **`createJob`** brangiausias: sukuria darbą ir išsiunčia išsamų `JobCreated`.
  v0.2 užpildė 7 naujus darbo lizdus, v0.3 – 4: adresai sujungti su terminais
  ir suma, o 3 ir 4 lizdai lieka nuliniai iki ginčo ar pateikimo. Skirtumas ≈ 3 × 22 100 = 66 300 gas,
  išmatuota −66 126. Kiti `createJob` kvietimai: v0.2 – 210589, v0.3 – 144463,
  nes `jobCount` ir `totalLocked` jau nenuliniai.
- **`acceptJob`** v0.2 rašė būseną į tuščią lizdą (`Funded` = 0). v0.3 būsena yra
  tame pačiame lizde kaip vykdytojo adresas, todėl keičiamas jau užpildytas lizdas,
  o adresas ir būsena perskaitomi vienu skaitymu.
- **`submitWork`** v0.2 kūrė du naujus lizdus (maiša ir peržiūros terminas),
  v0.3 – vieną: terminas įrašomas kartu su būsena.
- **`cancelJob`** v0.2 buvo brangesnis už `approveWork`, nes `Funded` būseną keitė
  iš nulio. v0.3 abu kainuoja panašiai.
- **Užbaigimo funkcijos** sutaupo mažiau: jų pagrindinė kaina – `balances`,
  `totalLocked` ir `totalWithdrawable` atnaujinimas, o pakavimas sumažina tik
  skaitymų skaičių. Ginčo sprendimas priskiria lėšas dviem gavėjams, todėl
  kainuoja daugiau nei vieno gavėjo atlygio patvirtinimas.
- **`withdraw`** darbo duomenų neliečia, todėl nepasikeitė. Jo kainą lemia
  kredito ir bendros sumos atnaujinimas, ETH pervedimas ir `Withdrawal` įvykis.

Kompromisas: supakuoti laukai skaitomi su papildomu bitų maskavimu, o `getJob`
sukuria atminties kopiją senuoju formatu. Tai pigu ir neįtakoja ABI. Įmoka
apribota `2^96 − 1` wei (≈ 79 mlrd. ETH) – daugiau nei visas ETH kiekis.

## 4. Mokestis ir pervedama suma

Pirmojo `createJob` kvitas: `gasUsed = 161563`,
`effectiveGasPrice = 1771086255 wei`.

`161563 × 1771086255 = 286142008616565 wei = 0,000286142008616565 ETH`.

Tai tinklo transakcijos mokestis. Atskirai sutartis gavo `value = 0,01 ETH`.
Šios transakcijos siuntėjo išlaida yra įmoka ir mokestis kartu.
`effectiveGasPrice` skaitomas iš tikro kvito; 3 gwei riba nenaudojama kaip
faktiškai sumokėta kaina. v0.2 tas pats veiksmas kainavo
`227689 × 1770651755 = 403157927444195 wei`. Net nekintant `gasUsed`, kitas tinklas
ir blokas gali turėti kitą mokestį. [Ethereum mokesčių paaiškinimas](https://ethereum.org/developers/docs/gas/).

## 5. Skaitymas per eth_call

Scenarijus atskirai išsiunčia tikrą `eth_call` su ABI užkoduotu `getJob(0)`.
Pilna užklausa, grąžinti baitai ir iškoduotas darbas saugomi JSON lauke `ethCall`.
Gauta būsena `Completed` (3) ir pradinė 0,01 ETH įmoka.

| Patikra | Prieš | Po |
|---|---:|---:|
| Bloko numeris | 36 | 36 |
| Užsakovo nonce | 18 | 18 |
| Sutarties likutis, wei | 0 | 0 |

Sutampa ir piniginės balansas, darbo duomenys bei visa apskaita. Mazgas vykdo
skaičiavimą savo vietinėje būsenos kopijoje, tačiau `eth_call` neįtraukia
transakcijos į grandinę, nesukuria kvito ir neima tinklo transakcijos mokesčio.
Būseną keičiantis kvietimas siunčiamas kaip pasirašyta transakcija, patvirtinamas
bloke ir turi mokamą kvitą. [JSON-RPC metodai ir kvito laukai](https://ethereum.org/developers/docs/apis/json-rpc/).

Matavimas atliktas sutarties lygiu. Sąsajos veiksmų ir MetaMask patikra lieka
bendrai DApp integracijai.

## 6. Pokytis nuo v0.3 (`137c9f2`)

Pateikiamoje versijoje sutarties logika ir saugyklos išdėstymas nepakeisti, tačiau
v0.1 vidinių pavadinimų pertvarka pridėjo atskirą `jobCount` didinimą ir
`uzsakovoDalis` kintamąjį. Dėl to `createJob` brangesnis 2 gas, lėšas
priskiriančios funkcijos – 21 gas. Patikrinta: grąžinus tik šias dvi išraiškas,
gaunami tikslūs v0.3 skaičiai (161561, 83464, 105578). Skaitomumas pasirinktas
sąmoningai. Pervadinti kintamieji ir komentarai keičia
kompiliatoriaus metaduomenis, todėl skiriasi vykdomo kodo maiša; ABI ir lizdai
sutampa (patikrinta su kompiliatoriaus `storageLayout`).

# Patikra ir versijų palyginimas

## 1. Paleidimas

Reikia Node.js 24, Git, `tar` ir įdiegtų užrakintų priklausomybių (`npm ci`).
Palyginimas vyksta vietoje, be viešo RPC ar papildomo kompiliatoriaus atsisiuntimo.

```sh
npm test
node scripts/compare-versions.js 061d110 HEAD reports/latest
```

Argumentai: bazinė versija, nauja versija ir rezultatų aplankas. Be argumentų
bazinė versija – pirmas egzistuojantis iš `v0.2`, `V0.2-Blockchain`,
`origin/V0.2-Blockchain` ir v0.2 commit `061d110`; nauja – `HEAD`. v0.2 ir v0.3
šakos sujungtos į `main` ir ištrintos, todėl v0.2 nurodoma commit numeriu.

Prieš palyginimą reikia įrašyti kodo ir testų pakeitimus. Skriptas skaito Git
versijas, sukuria laikinas jų kopijas ir pabaigoje jas pašalina. Šakos ir darbiniai
šaltiniai nekeičiami. Nauji rezultatai rašomi į ignoruojamą `reports/latest`;
pateikimo matavimai saugomi atskirai `reports/reference`.

## 2. Vienodos sąlygos

| Sąlyga | Patikra |
|---|---|
| Kodas | Kiekvienoje kopijoje paliekama tos versijos sutartis ir diegimo įrankiai. |
| Testai | Abiejose kopijose vykdomas tas pats naujos versijos `test/` rinkinys (SHA-256 sutampa). |
| Pagalbinės sutartys | Tie patys `contracts/test/` failai įkeliami tik testavimui. |
| Gas scenarijus | Abiem versijoms paleidžiamas tas pats naujos versijos `scripts/gas.js`. |
| Įrankiai | Sutampa priklausomybių užraktas ir įdiegtos tiesioginės versijos. |
| Kompiliavimas ir tinklas | Prieš testus palyginami faktiški Hardhat nustatymai: Solidity versija, optimizer, EVM versija, hardfork, chain ID, pradinė data, pradinis bazinis mokestis, bloko gas riba, paskyros ir kasimo režimas. |

Anksčiau buvo reikalaujama, kad `hardhat.config.js` sutaptų baitas į baitą. v0.1
pertvarka pervadino kompiliatoriaus parinkimo funkciją, todėl tekstas skiriasi, nors
nustatymai tie patys. Dabar lyginami patys nustatymai; jei bent vienas skiriasi,
palyginimas sustabdomas prieš paleidžiant testus.

`comparison.json` įrašo abu commit, testų rinkinio SHA-256, sutarties šaltinio ir
vykdomo kodo maišas, abiejų versijų nustatymus, sėkmingų bei nesėkmingų testų
skaičius (nesėkmingiems – failą ir klaidą) ir pirmų kvietimų `gasUsed`.
`baseline-*` ir `candidate-*` failai saugo detalius testų rezultatus, žurnalus ir
pilnus gas kvitus.

## 3. Rezultatas

Palyginimas atliktas 2026-12-09, Node.js 24.22.3, Solidity 0.8.28.

| Patikra | v0.2 (`061d110`) | Pateikiama (`4f79ca4`) |
|---|---:|---:|
| Tas pats 125 testų rinkinys | 109/125 | 125/125 |
| v0.2 laikų 89 testai | 89/89 | 89/89 |
| Gavėjo elgsena ir priverstinis ETH | 9/9 | 9/9 |
| Diegimo duomenų patikra | 9/10 | 10/10 |
| Diegimo duomenų išsaugojimas | 0/3 | 3/3 |
| Vykdytojo grąžinimas | 0/10 | 10/10 |
| Saugomų laukų ribos | 2/4 | 4/4 |
| `createJob` / `acceptJob` / `submitWork` gas | 227689 / 51853 / 82292 | 161563 / 32833 / 56349 |

v0.2 nepraeina 16 testų. Jie suskirstyti pagal priežastį:

| Priežastis | Testai | Paaiškinimas |
|---|---:|---|
| Tikras elgsenos skirtumas | 10 | v0.2 neturi `refundClient`, todėl priimto darbo įmoka grąžinama tik po darbo termino. |
| Tikras elgsenos skirtumas | 1 | v0.2 nepatikrindavo `sourceHash`; pakeista šaltinio maiša buvo priimama. |
| Tikras elgsenos skirtumas | 1 | v0.2 priimdavo įmoką, didesnę nei `2^96 − 1` wei. |
| Tikras elgsenos skirtumas | 1 | v0.2 kiekvieną lauką laikė atskirame lizde, todėl `createJob` užpildo kitus lizdus. |
| Nauja įrankių sąsaja | 2 | v0.2 neturi `idiegtiSutarti(katalogas)` ir `gautiSaltinioDuomenis`. |
| Aplinka | 1 | v0.2 `deploy()` reikalauja Git, o laikina kopija nėra Git saugykla, todėl diegimas nepasiekia failo įrašymo. Iš kodo matyti, kad v0.2 demonstracija visada perrašydavo `deployments/31337.json`. |

Pervadintos testų pagalbinės funkcijos klaidų nesukėlė: diegimo patikros testai
naudoja `tikrintiDiegima`, o v0.2 kopijoje – senąjį `checkDeployment`, todėl v0.2
praeina 9 iš 10 patikros testų. Vienintelis nepraėjęs – `sourceHash` skirtumas.

Visi kiti testai sutampa: sutarties taisyklės, teisės, terminai ir apskaita
nepasikeitė. Pablogėjimų nenustatyta; vienintelis naujas apribojimas – įmokos
riba, kuri didesnė už visą ETH kiekį. Gas pokyčiai paaiškinti [gas analizėje](gas.md).

## 4. ABI, saugykla ir vykdomas kodas

Lyginant su v0.3 (`137c9f2`) ir prieš šio etapo pertvarką (`7c960e0`), ABI ir
saugyklos išdėstymas sutampa: kompiliatoriaus `storageLayout` duoda tuos pačius
būsenos kintamųjų lizdus ir tuos pačius `StoredJob` laukų tipus, eiliškumą,
lizdus ir poslinkius. Skiriasi tik vidiniai pavadinimai (`jobs` → `darbai`,
`withdrawing` → `vykstaIsmokejimas`). `integration/TrustEscrow.abi.json` po
`npm run export:abi` nepasikeitė.

Pervadinti kintamieji ir komentarai keičia kompiliatoriaus metaduomenis, todėl
vykdomo kodo maiša kita nei v0.3: pateikiamos versijos `runtimeCodeHash`
nurodytas `reports/reference/gas.json`. Prieš naudojant senesnį diegimo failą,
sutartį reikia įdiegti iš naujo; `check:local` tokį neatitikimą aptinka.

## 5. Vietinis mazgas

| Žingsnis | Rezultatas |
|---|---|
| `npm run deploy:local` | Sutartis `0x5FbD…0aa3`, įrašytas `deployments/31337.json` |
| `npm run check:local` | Kodas, ABI, šaltinio maiša ir kvitas sutampa |
| `npm run demo:local` | Atskira demonstracijos sutartis `0xe7f1…0512`, diegimo failas neįrašytas |
| `npm run check:local` | Vėl patvirtinta `0x5FbD…0aa3` sutartis |
| `deployments/31337.json` SHA-256 | Prieš ir po demonstracijos sutampa |

Tai pirmo studento sutarties ir įrankių patikra. Bendram poros projektui dar
reikia patikrinti DApp bei MetaMask.

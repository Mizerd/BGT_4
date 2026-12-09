# Sepolia diegimas

**Būsena:** sutartis įdiegta Sepolia tinkle ir patikrinta. 2026-12-09 per viešą RPC
patikrinta: kodo `keccak256` sutampa su `runtimeCodeHash`, `jobCount` = 0. DApp
scenarijus su MetaMask dar neatliktas, todėl [įrodymų lentelė](#3-įrodymai) neužpildyta.

## Įdiegta sutartis

| Laukas | Reikšmė |
|---|---|
| Tinklas / chain ID | Sepolia / `11155111` |
| Sutarties adresas | [`0xfC032df69A7EAAA547a002713216ac7700Aa2F60`](https://sepolia.etherscan.io/address/0xfC032df69A7EAAA547a002713216ac7700Aa2F60) |
| Diegimo transakcija | [`0x65a4e239…8a236da3`](https://sepolia.etherscan.io/tx/0x65a4e2391b2e6870ad77846f7d4e2f84734881f93e134ff69a3333bd8a236da3) |
| Blokas | [`12302208`](https://sepolia.etherscan.io/block/12302208) |
| Diegėjas | [`0x1D228b7428Faa35E0e06a1B087c480FEeb22B98d`](https://sepolia.etherscan.io/address/0x1D228b7428Faa35E0e06a1B087c480FEeb22B98d) |
| Kodo versija | `c2fbb7580fbb7a4bd0c18f545fbee007988c9140`, `sourceDirty: false` |
| Šaltinio SHA-256 | `d6603de55cb68bd9681f85e8262842583ec0f747fe1cbfbf8902bc411083074b` |
| Vykdomo kodo `keccak256` | `0xecb267507092b94cd9e125692cd19d93bde28d2f15fa50012aa2d9df37de6028` |

Adresas ir ABI sąsajai – [`deployments/11155111.json`](../deployments/11155111.json)
(tik vieši duomenys). Patikra:

- `npm run check:sepolia` patvirtino tinklą, kodą, ABI, šaltinio maišą ir diegimo kvitą.
- Atskirai per viešą Sepolia RPC patikrinta: kvito būsena sėkminga, sukurtas tas
  pats adresas, sutampa blokas ir jo maiša, o adresu esančio kodo `keccak256`
  sutampa su `runtimeCodeHash` ir su `reports/reference/gas.json` matuota versija.
- `sourceHash` sutampa su `contracts/TrustEscrow.sol` commit `c2fbb75`, ABI – su
  `integration/TrustEscrow.abi.json`.

Po diegimo `contracts/TrustEscrow.sol` pakeistas tik vienas komentaras, todėl
`sourceHash` ir kompiliuoto kodo maiša nebesutampa su `main`. Sepolia diegimą
tikrinti iš įdiegtos versijos: `git checkout c2fbb75 && npm run check:sepolia`.

## 1. Paruošimas

Reikia Sepolia RPC adreso ir atskiros testinės piniginės su testiniu ETH.
Užsakovas, vykdytojas ir arbitras turi naudoti skirtingus adresus; veiksmus
siunčiančioms paskyroms taip pat reikia testinio ETH transakcijų mokesčiams.

```sh
cp .env.example .env
```

`.env` faile užpildyti `SEPOLIA_RPC_URL` ir `SEPOLIA_PRIVATE_KEY` (64 hex
skaitmenys su `0x` pradžia). Raktas naudojamas tik diegimo paskyrai;
kitų dalyvių raktai į šį failą nereikalingi. `.env` ignoruojamas Git.

```sh
npm ci
npm run compile
npm test
npm run deploy:sepolia
npm run check:sepolia
```

Diegimas tikrina chain ID `11155111`, paskyrą ir teigiamą testinio ETH likutį,
laukia dviejų patvirtinimų ir išsaugo `deployments/11155111.json`.
Trūkstant nustatymų darbas sustabdomas. `sourceCommit`, `sourceHash` ir
`runtimeCodeHash` susieja diegimą su tikru kodu. Sepolia diegimas atmetamas, jei
projektas ne Git kopijoje (pvz., išskleistas iš ZIP) arba turi neįrašytų sekamų
failų pakeitimų, todėl `sourceDirty` visada `false`, o `sourceCommit` – tikras commit.

Vietinis `deployments/31337.json` ignoruojamas: jį perrašo tik `deploy:local`,
o `demo` ir `demo:local` diegimo failų nekeičia.
`deployments/11155111.json` įrašomas į Git: iš jo DApp gauna viešo diegimo adresą ir ABI.
Jame nėra privačių raktų, tik viešas adresas, kvitas ir kodo maišos.

## 2. DApp scenarijus Sepolia tinkle

**Paskyros.** MetaMask sukurti tris atskiras testines paskyras: užsakovą,
vykdytoją ir arbitrą (adresai turi skirtis, kitaip sutartis atmeta `createJob`).
Tikrų lėšų turinčių paskyrų nenaudoti. Užsakovui reikia įmokos ir mokesčių
(~0,005 ETH), vykdytojui – mokesčiams už 3 transakcijas (~0,002 ETH), arbitras
šiame scenarijuje nepasirašo. Testinio ETH gauti iš Sepolia dalytuvo (pvz.
[Google Cloud](https://cloud.google.com/application/web3/faucet/ethereum/sepolia))
užsakovo adresui, o dalį MetaMask pervesti vykdytojui.

**Paleidimas** projekto šaknyje:

```sh
npm --prefix frontend run setup   # vieną kartą
npm --prefix frontend start
```

1. Atidaryti <http://127.0.0.1:5173>, paspausti **Connect MetaMask** ir pažymėti
   visas tris paskyras.
2. Paspausti **Switch to Sepolia** (MetaMask turi būti įjungta *Show test networks*).
   Antraštėje turi būti `Sepolia (11155111)` ir sutarties adresas `0xfC03…2F60`;
   kitu atveju sąsaja parodo klaidą (nėra diegimo failo arba nesutampa kodas).
3. Atlikti veiksmus, paskyrą keičiant MetaMask (puslapis neperkraunamas):

| # | MetaMask paskyra | Mygtukas | Funkcija | Laukiamas įvykis |
|---:|---|---|---|---|
| 1 | Užsakovas | **Create contract**: vykdytojo ir arbitro adresai, įmoka `0.001`, terminas ir peržiūra pagal nutylėjimą | `createJob` + ETH | `JobCreated` |
| 2 | Vykdytojas | Pasirinkti sutartį sąraše → **Accept contract** | `acceptJob` | `JobAccepted` |
| 3 | Vykdytojas | **Deliver work**: maiša arba failas (skaičiuojamas SHA-256) | `submitWork` | `WorkSubmitted` |
| 4 | Užsakovas | **Approve work** | `approveWork` | `JobCompleted` |
| 5 | Vykdytojas | **Withdraw** (šalia kredito) | `withdraw` | `Withdrawal` |

Po kiekvieno veiksmo skiltyje *Transactions* rodoma maiša su
`sepolia.etherscan.io` nuoroda – ją iškart nusikopijuoti. Sąrašas laikomas tik
puslapio atmintyje: perkrovus ar pakeitus tinklą jis išvalomas (maišos lieka
MetaMask *Activity*). Papildomai galima parodyti MetaMask atmestą pasirašymą ir
**Show all actions** veiksmą, kurį sutartis atmeta be transakcijos.

`scripts/demo.js` skirtas vietinėms atrakintoms paskyroms ir šio scenarijaus nepakeičia.

## 3. Įrodymai

Penkios maišos įrašomos scenarijaus tvarka:

```sh
npm run evidence:sepolia -- <createJob> <acceptJob> <submitWork> <approveWork> <withdraw>
```

Skriptas naudoja `SEPOLIA_RPC_URL` iš `.env` arba viešą Sepolia RPC, patikrina, kad
kiekviena transakcija nusiųsta `deployments/11155111.json` adresu ir įvykdyta
sėkmingai, iškoduoja `TrustEscrow` įvykius su ABI ir išveda Markdown lentelę.
Ja pakeisti žemiau esančią lentelę ir tą pačią įdėti į README.

| Žingsnis | Funkcija | Siuntėjas | Blokas | Įvykiai | Etherscan |
|---:|---|---|---:|---|---|
| 1 | `createJob` | TODO: užsakovo adresas | TODO | `JobCreated` | TODO: tx maiša |
| 2 | `acceptJob` | TODO: vykdytojo adresas | TODO | `JobAccepted` | TODO: tx maiša |
| 3 | `submitWork` | TODO: vykdytojo adresas | TODO | `WorkSubmitted` | TODO: tx maiša |
| 4 | `approveWork` | TODO: užsakovo adresas | TODO | `JobCompleted` | TODO: tx maiša |
| 5 | `withdraw` | TODO: vykdytojo adresas | TODO | `Withdrawal` | TODO: tx maiša |

Visi sutarties įvykiai – [Etherscan *Events*](https://sepolia.etherscan.io/address/0xfC032df69A7EAAA547a002713216ac7700Aa2F60#events).
Sutarties šaltinis Etherscan dar nepatvirtintas, todėl įvykiai ten rodomi kaip
neiškoduotos `topics`. Jiems iškoduoti: *Contract → Verify and Publish*, Solidity
(Single file), kompiliatorius `v0.8.28`, optimizavimas 200, EVM `cancun`, licencija
GPL-3.0, kodas – `git show c2fbb75:contracts/TrustEscrow.sol`.

Pridėti DApp ekranvaizdį su Sepolia tinklu ir *Transactions* sąrašu. Pateikiamos
tik tikros nuorodos; lentelė neužpildoma vietinio tinklo duomenimis.

Šaltiniai: [Ethereum tinklai ir dalytuvai](https://ethereum.org/en/developers/docs/networks/),
[Sepolia Etherscan](https://sepolia.etherscan.io/).

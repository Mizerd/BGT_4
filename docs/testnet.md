# Sepolia diegimas

**Būsena:** sutartis įdiegta Sepolia tinkle ir patikrinta. Viešas DApp scenarijus
su MetaMask ir jo įrodymai dar neatlikti.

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

## 2. Scenarijus per DApp

1. Perduoti sąsajai naują diegimo JSON; piniginėje pasirinkti Sepolia.
2. Užsakovo paskyra sukurti darbą, nurodyti kitus du dalyvius ir įnešti mažą testinę sumą.
3. Vykdytojo paskyra priimti darbą ir pateikti rezultato maišą.
4. Užsakovo paskyra patvirtinti rezultatą.
5. Vykdytojo paskyra atsiimti priskirtas lėšas.
6. Patikrinti paskyros keitimą, atsisakymą pasirašyti ir neleistiną veiksmą.
7. Naršyklėje peržiūrėti patvirtintas transakcijas ir sutarties įvykius.

Sąsaja gali veikti vietoje. `scripts/demo.js` skirtas vietinėms atrakintoms
paskyroms; jis nepakeičia scenarijaus per DApp ir MetaMask.

## 3. Pateikimo įrodymai

| Įrašyti į bendrą README | Iš kur gauti |
|---|---|
| Tinklas ir sutarties adresas | Faktinis `deployments/11155111.json`. |
| Kodo versija | To paties failo `sourceCommit` ir pasirinkta Git žyma. |
| Diegimo bei pagrindinių veiksmų nuorodos | Tikri transakcijų kvitai ir Sepolia Etherscan. |
| Būsenos bei lėšų rezultatas | DApp ir `getJob`, `balances`, `totalLocked`, `totalWithdrawable`. |
| Įvykiai ir trumpas scenarijaus paaiškinimas | Patvirtintų kvitų logs ir naršyklė. |
| Sąsajos ekranvaizdžiai | Tikras scenarijus su pasirinktu tinklu ir skirtingomis paskyromis. |

Vien diegimo transakcijos nepakanka viešo tinklo daliai. Pateikiamos tik tikros
nuorodos; testnet rezultatai neužpildomi vietinio tinklo transakcijų duomenimis.

Šaltiniai: [Ethereum tinklai ir dalytuvai](https://ethereum.org/en/developers/docs/networks/),
[Sepolia Etherscan](https://sepolia.etherscan.io/).

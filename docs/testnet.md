# Sepolia diegimas

**Būsena:** paruošti diegimo ir patikros įrankiai. Viešas diegimas, MetaMask
scenarijus ir naršyklės įrodymai šiame pakete dar neatlikti.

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

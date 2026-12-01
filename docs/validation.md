# Patikra ir versijų palyginimas

## 1. Paleidimas

Reikia Node.js 24, Git, `tar` ir įdiegtų užrakintų priklausomybių (`npm ci`).
Palyginimas vyksta vietoje, be viešo RPC ar papildomo kompiliatoriaus atsisiuntimo.

```sh
npm test
npm run compare
```

Numatyta bazinė versija – pirmas egzistuojantis iš `v0.2`, `V0.2-Blockchain`,
`origin/V0.2-Blockchain`; kandidatas – `HEAD`. Galima nurodyti kitus Git įrašus
bei rezultatų aplanką:

```sh
node scripts/compare-versions.js V0.2-Blockchain V0.3-Blockchain reports/latest
```

Prieš palyginimą reikia įrašyti kodo ir testų pakeitimus. Skriptas skaito Git
versijas, sukuria laikinas jų kopijas ir pabaigoje jas pašalina. Šakos ir darbiniai
šaltiniai nekeičiami. Nauji rezultatai rašomi į ignoruojamą `reports/latest`;
pateikimo matavimai saugomi atskirai `reports/reference`.

## 2. Vienodos sąlygos

| Sąlyga | Patikra |
|---|---|
| Kodas | Kiekvienoje kopijoje paliekama tos versijos sutartis ir diegimo įrankiai. |
| Testai | Abiejose kopijose vykdomas tas pats v0.3 `test/` rinkinys. |
| Pagalbinės sutartys | Tie patys `contracts/test/` failai įkeliami tik testavimui. |
| Gas scenarijus | Abiem versijoms paleidžiamas tas pats v0.3 `scripts/gas.js`. |
| Įrankiai | Sutampa priklausomybių užraktas ir įdiegtos tiesioginės versijos. |
| Tinklas | Atskiras Hardhat tinklas kiekvienam vykdymui, ta pati pradinė data. |
| Kompiliavimas | Tikrinamas konfigūracijos turinys ir faktiškai naudoti nustatymai. |

`comparison.json` įrašo abu commit, testų rinkinio SHA-256, sutarties šaltinio ir
vykdomo kodo maišas, kompiliatorių, tinklo parametrus, sėkmingų bei nesėkmingų
testų skaičius ir pirmų kvietimų `gasUsed`. `baseline-*` ir `candidate-*` failai
išsaugo detalius testų rezultatus, žurnalus ir pilnus gas kvitus.

## 3. Rezultatas

| Patikra | v0.2 (`061d110`) | v0.3 (`137c9f2`) |
|---|---:|---:|
| Tas pats 121 testų rinkinys | 109/121 | 121/121 |
| v0.2 laikų 89 testai | 89/89 | 89/89 |
| Gavėjo elgsena ir priverstinis ETH | 9/9 | 9/9 |
| Diegimo duomenų patikra | 9/10 | 10/10 |
| Vykdytojo grąžinimas | 0/10 | 10/10 |
| Saugomų laukų ribos | 2/3 | 3/3 |
| `createJob` / `acceptJob` / `submitWork` gas | 227689 / 51853 / 82292 | 161561 / 32833 / 56349 |

v0.2 nepraeina 12 testų, ir visi jie susiję su v0.3 pakeitimais:

- **Diegimo patikra.** v0.2 nepatikrindavo deklaruotos `sourceHash`; pakeista
  maiša buvo priimama. v0.3 ją lygina su dabartinio `TrustEscrow.sol` SHA-256.
- **Vykdytojo grąžinimas.** v0.2 neturi `refundClient`, todėl priimto darbo įmoka
  užsakovui grąžinama tik po darbo termino, net jei vykdytojas sutinka nutraukti.
- **96 bitų riba.** v0.3 saugo sumą `uint96` lauke ir atmeta didesnę įmoką;
  v0.2 tokią priimdavo. Kiti du ribų testai praeina abiem versijoms – reikšmės
  išsaugomos tiksliai.

Visi kiti testai sutampa: sutarties taisyklės, teisės, terminai ir apskaita
nepasikeitė. Pablogėjimų nenustatyta; vienintelis naujas apribojimas – įmokos
riba, kuri didesnė už visą ETH kiekį. Gas pokyčiai paaiškinti [gas analizėje](gas.md).

Palyginimo komanda baigiasi klaida, jei galutinėje versijoje lieka nepraėjusių
ar praleistų testų. Vykdymo laikai nėra spartos pagerėjimo įrodymas.

Tai pirmo studento sutarties ir įrankių patikra. Bendram poros projektui dar
reikia patikrinti DApp bei MetaMask su abiem versijomis.

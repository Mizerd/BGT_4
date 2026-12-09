# v0.2 ir v0.3 palyginimas

## Sąlygos

Abi versijos tikrintos tuo pačiu naršyklės testu (`tools/gui-test.js` iš v0.3):
tas pats scenarijus ir tos pačios 39 patikros, ta pati testinė piniginė. Kiekvienam
paleidimui sukuriamas naujas Hardhat mazgas ir ta pati sutartis tuo pačiu adresu,
todėl pradinė būsena sutampa. v0.2 – įrašas `773cfce`, paleistas su `--app`.
Po du paleidimus, pakaitomis.

```sh
git worktree add ../v02 773cfce
(cd ../v02/frontend && npm ci)
npm run test:gui -- --app ../v02/frontend --metrics v02.json
npm run test:gui -- --metrics v03.json
```

Matuojamos visos užklausos, kurias puslapis siunčia piniginei (MetaMask), ir trukmė.
Neapdoroti rezultatai – [`comparison.json`](comparison.json).

## Rezultatai

| Rodiklis | v0.2 (1 / 2) | v0.3 (1 / 2) | Pokytis |
|---|---:|---:|---:|
| GUI patikros | 39/39 / 39/39 | 39/39 / 39/39 | – |
| Užklausos piniginei | 1250 / 1252 | 1108 / 1108 | −11 % |
| `eth_call` (sutarties skaitymai) | 473 / 473 | 363 / 363 | −23 % |
| Pilni būsenos nuskaitymai (`eth_getBlockByNumber`) | 89 / 89 | 67 / 67 | −25 % |
| `eth_getBalance` | 87 / 87 | 65 / 65 | −25 % |
| Trukmė, s | 11,23 / 11,25 | 11,37 / 11,38 | +1 % |
| Vieneto testai (`npm test`) | 20/20 | 20/20 (+4 tikrinimai) | – |

## Išvada

- **Pagerėjo.** Po kiekvienos transakcijos v0.2 paleisdavo du pilnus nuskaitymus
  lygiagrečiai (naujo bloko įvykis ir transakcijos pabaiga), o senesnį rezultatą
  tik išmesdavo. v0.3 vienu metu vykdo vieną nuskaitymą ir, jei reikia, dar vieną
  po jo – sutarties skaitymų sumažėjo ketvirtadaliu, o rodomi duomenys tie patys
  (visos 39 patikros praeina). Taip pat: pagreitinta MetaMask transakcija rodoma
  kaip patvirtinta, trumpesnis balansas, sutarties adresas su Etherscan nuoroda,
  paleidimas viena komanda.
- **Nepakito.** Funkcionalumas ir testų rezultatai; trukmė (skirtumas 1 %, jį lemia
  laukimas naršyklėje, ne užklausų skaičius).
- **Pablogėjo.** Neaptikta. Pagreitintos ar atšauktos transakcijos kelias (`send`)
  automatiškai netikrintas, nes testinė piniginė transakcijų nekeičia; patikrintas
  tik klaidos pranešimas vieneto testu.

# Sutarties patikra

Gavėjų elgsenos testai parašyti prieš v0.3 sutarties pakeitimus ir praeina su
v0.2 bei v0.3 kodu. Vėlesni pakeitimai (`refundClient` ir saugyklos pakavimas)
`withdraw` kelio nekeičia; tie patys testai tai patikrina po kiekvieno pakeitimo.

| Patikra | Rezultatas | Testai |
|---|---|---:|
| Gavėjas atmeta ETH | Kreditas ir apskaita atkuriami, kiti mokėjimai ir vėlesnis bandymas veikia. | 2/2 |
| Gavėjas kartoja `withdraw` | Vienas mokėjimas; perduota klaida atšaukia visą bandymą. | 2/2 |
| Gavėjas kviečia kitą funkciją | Svetimo darbo teisės neatsiranda; teisėtas naujas kreditas neprarandamas. | 3/3 |
| ETH pervedamas be darbo | Likutis padidėja, bet darbai, kreditai ir teisėtos išmokos nesikeičia. | 2/2 |

Paleidimas:

```sh
npx hardhat test test/security.test.js test/forced-ether.test.js
```

Atmetimo atvejais lyginami darbo laukai, kreditas, rezervuotos ir atsiimamos lėšos.
Gavėjo sutartis tikrina būseną paties ETH gavimo metu: siunčiama suma jau nurašyta.

## Sprendimai

- Palikta atskira `withdraw` funkcija, prieš išorinį kvietimą nurašanti kreditą.
  Gavėjo klaida atšaukia transakciją, todėl kreditas neprarandamas.
- Pakartotinis atsiėmimas užrakinamas. Kiti teisėti, ETH nesiunčiantys veiksmai
  gavėjo kvietimo metu leidžiami; testai patikrina abiejų gavėjų apskaitą.
- Likutis gali būti didesnis už `totalLocked + totalWithdrawable`.
  Vienodas dydis nėra universalus invariantas: priverstinis ETH nesukuria kredito.
- Administratoriaus teisė pasiimti perteklių nepridėta. Toks ETH lieka sutartyje.
- `refundClient` gali kviesti tik vykdytojas ir tik atsisakydamas savo paties
  teisės į mokėjimą; visa įmoka grįžta užsakovui, kitų šalių lėšos nepaliečiamos.
- Supakuoti laukai (`uint96` suma, `uint64` terminai, `uint32` peržiūra) įrašomi
  tik po ribų patikros, todėl reikšmės nenukerpamos. Didesnė nei `2^96 − 1` wei
  įmoka atmetama su `InvalidAmount`.

Pagalbinės sutartys yra [`contracts/test`](../contracts/test/).
`ForceEther` naudoja `selfdestruct` tik konstruktoriuje priverstiniam pervedimui
patikrinti; kompiliatoriaus įspėjimas taikomas šiam testų failui.
Įprastas diegimo scenarijus diegia tik `TrustEscrow`.

## Ribos

Šie testai neįrodo visų galimų klaidų nebuvimo. Sutartis nepatikrina darbo
kokybės ar arbitro sprendimo sąžiningumo. ETH nuolat atmetantis gavėjas negalės
atsiimti į savo adresą, tačiau jo kreditas išliks ir neblokuos kitų mokėjimų.
Piniginės, GUI ir viešojo tinklo eiga šiame patikrinime nedalyvavo.

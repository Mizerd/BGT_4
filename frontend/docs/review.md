# DI peržiūra (v0.3)

## Įrankis ir atskleidimas

- **Įrankis:** Claude Code (komandinė eilutė), modelis **Claude Opus 5.5**
  (`claude-opus-5-5`), 2026-12-09.
- **Atskleidimas:** šiuo įrankiu parašytas ir v0.2, ir v0.3 sąsajos kodas, testai ir
  aprašai. 2 studentas nustatė reikalavimus ir apribojimus, rankiniu būdu išbandė
  DApp su MetaMask ir priėmė sprendimus dėl pasiūlymų. 1 studento sutartis, testai ir
  skriptai nekeisti.

## Kryptys

1. Sąsajos klaidų ir transakcijų eigos apdorojimas.
2. Duomenų skaitymas iš sutarties (perteklinės užklausos).
3. Paleidimo patogumas ir rodomi duomenys.

## Reikšmingos užklausos

1. „Perform AI-assisted frontend review and implement improvements. Document AI
   prompts, findings and improvements. Compare v0.2 and v0.3 under identical
   conditions.“
2. „is there any way to write some npm commands in root and everything gets set up?“
3. „work on the rest, all that is left. reference the task details in "4 darbas -
   Ismaniosios sutartys ir DApps - LT (2026).pdf"“

Kartu įrankiui pateikta: užduoties formuluotės 4–5 skyriai, visas `frontend/` kodas
(v0.2), sutarties ABI ir klaidos, GUI bei MetaMask testų rezultatai.

## Sąveikos žurnalas

| Etapas | Kas įvyko |
|---|---|
| v0.2 | Automatinis testas su tikru MetaMask rado 2 klaidas (antraštė neatsinaujindavo prisijungus nepalaikomame tinkle; tinklą pridėjus po prisijungimo MetaMask atmesdavo transakcijas, klaida 4100). Ištaisyta v0.2 įraše `879d4b9`. |
| v0.2 | Studentas paklausė, ko trūksta pagal formuluotę; įrankis nurodė, kad GUI neleidžia parodyti sutarties atmesto veiksmo. Pridėtas „Show all actions“ (`784610b`). |
| v0.3 | Įrankis peržiūrėjo v0.2 kodą ir pateikė toliau išvardytus radinius; studentas paprašė paleidimo viena komanda. |
| v0.3 | Priimti pasiūlymai įgyvendinti, palyginimas atliktas tuo pačiu GUI testu ([rezultatai](validation.md)). |

## Radiniai ir sprendimai

| # | Kryptis | Radinys | Sprendimas | Įrodymas |
|---|---|---|---|---|
| 1 | Skaitymas | Po kiekvienos transakcijos paleidžiami du pilni nuskaitymai lygiagrečiai (naujo bloko įvykis ir transakcijos pabaiga); v0.2 senesnį rezultatą išmesdavo, bet užklausos vis tiek siunčiamos. | **Priimta.** Vienu metu vienas nuskaitymas ir, jei per jį atsirado naujų duomenų, dar vienas. | Tas pats GUI testas: `eth_call` 473 → 363, visos 39 patikros praeina ([palyginimas](validation.md)). |
| 2 | Transakcijos | MetaMask „Speed up“ pakeičia transakciją; ethers `wait()` meta `TRANSACTION_REPLACED`, todėl v0.2 rodytų „failed“, nors pakeista transakcija įvykdyta. | **Priimta.** Pagreitinta laikoma patvirtinta (rodoma nauja maiša), atšaukta – „cancelled in MetaMask“. | Vieneto testas klaidos pranešimui. `send` kelias automatiškai netikrintas: testinė piniginė transakcijų nekeičia. |
| 3 | Rodymas | Piniginės balansas rodomas su 18 skaitmenų po kablelio. | **Priimta.** Antraštėje 4 skaitmenys; kreditai ir sumos lieka tikslūs. | Vieneto testas `shortEth`, ekranvaizdis. |
| 4 | Rodymas | Nerodomas sutarties adresas, todėl Sepolia sutarties negalima patikrinti Etherscan. | **Priimta.** Adresas rodomas, Sepolia – su nuoroda. | Vieneto testas `addressLink`, ekranvaizdis. |
| 5 | Paleidimas | Reikia 3 terminalų ir diegimo rankiniu būdu; studentas gavo klaidą „deployments/31337.json was not found“. | **Priimta.** `npm --prefix frontend run setup` ir `run local`: paleidžia mazgą, jei jo nėra, įdiegia, jei sutarties nėra ar kodas pasikeitė, ir paleidžia sąsają. | Atkuriamas bandymas atskiroje tinklo erdvėje: naujas paleidimas, esamas mazgas be diegimo, esamas diegimas – visi trys veikė, Ctrl+C sustabdo mazgą. |
| 6 | Rodymas | Keičiant tinklą puslapis perkraunamas ir transakcijų sąrašas dingsta. | **Atmesta.** Būsena visada skaitoma iš sutarties, istoriją saugo MetaMask ir Etherscan; saugojimas naršyklėje pridėtų sudėtingumo. | – |
| 7 | Skaitymas | Kiekvienu bloku skaitomi visi darbai (puslapiais po 50). | **Atmesta šiam darbui.** Darbų nedaug; skaitymas pagal įvykius būtų sudėtingesnis. Perteklių mažina 1 radinys. | – |
| 8 | Teisės | Mygtukų slėpimas nepakeičia teisių tikrinimo. | **Keisti nereikia.** Teises tikrina sutartis; prieš MetaMask langą veiksmas patikrinamas `eth_call`. | GUI testas: svetima paskyra su „Show all actions“ gauna „This account is not allowed to do this.“ |
| 9 | Aprašas | README paskyrų rolės (#1–#3) nesutampa su 1 studento diegimo skripto (#0–#2). | **Priimta.** README suderintas su skriptu. | `npm run deploy:local` išvestis. |
| 10 | Transakcijos | Rankinio bandymo metu: puslapis rodė vykdytoją („Freelancer (you)“), bet `acceptJob` sutartis atmetė su `Unauthorized`. Transakcija buvo siunčiama iš MetaMask „pirmos prijungtos“ paskyros, o puslapis rodė paskyrą iš perjungimo įvykio – jos gali skirtis. | **Priimta.** Siunčiama visada iš puslapyje rodomos paskyros; jei MetaMask jos nesuteikia, prašoma „Edit connection“. | GUI testas: tylus paskyros pakeitimas MetaMask nebesiunčia transakcijos iš kitos paskyros; vieneto testas. |

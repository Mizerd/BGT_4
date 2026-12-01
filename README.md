# BGT 4 užduotis: TrustEscrow · v0.1

Paslaugų apmokėjimas per Solidity sutartį. Užsakovas įneša ETH, vykdytojas pateikia
darbo rezultatą, o mokėjimas atlaisvinamas po patvirtinimo arba ginčo sprendimo.
Tai porinio projekto pirmo studento dalis; interneto sąsaja dar nepridėta.

## 1. Problema ir modelis

Užsakovas nenori mokėti iš anksto, o vykdytojas – dirbti be garantijos, kad jam
bus sumokėta. Sutartis laiko įmoką, kol paaiškėja rezultatas, ir pati skaičiuoja,
kam lėšos priklauso. Nė viena šalis negali vienašališkai pasiimti visos sumos.

| Dalyvis | Teisės |
|---|---|
| Užsakovas | Sukuria ir finansuoja darbą, atšaukia nepriimtą darbą, patvirtina rezultatą. |
| Vykdytojas | Priima darbą, pateikia rezultato maišą ir atsiima priklausančias lėšas. |
| Arbitras | Paskirsto ginčo sumą tarp abiejų šalių. |

Vienu metu gali veikti keli darbai su skirtingais dalyviais. Visų trijų dalyvių
adresai turi skirtis. Lėšos skaičiuojamos sveikaisiais `wei`; mokėjimas ir jo
atsiėmimas yra atskiros transakcijos.

| Bazinis prekybos modelis | TrustEscrow |
|---|---|
| Viena prekė ir vienas užsakymas | Neribotas nepriklausomų darbų skaičius, atskira kiekvieno apskaita |
| Kurjeris tik pažymi pristatymą | Arbitras gali padalyti sumą bet kokia wei proporcija |
| Atšaukimas tik prieš patvirtinimą | Atšaukimas, grąža po termino ir mokėjimas nesulaukus peržiūros |
| Terminų nėra | Darbo, peržiūros ir ginčo terminai pagal bloko laiką |

## 2. Sekų diagrama

```mermaid
sequenceDiagram
    actor U as Užsakovas
    participant S as Sutartis
    actor V as Vykdytojas
    actor A as Arbitras
    U->>S: createJob + ETH
    alt Darbas atšaukiamas prieš priėmimą
        U->>S: cancelJob
        U->>S: withdraw
        S-->>U: Grąžinamos lėšos
    else Darbas priimamas
        V->>S: acceptJob
        V->>S: submitWork
        alt Rezultatas patvirtinamas
            U->>S: approveWork
        else Ginčas per peržiūros terminą
            U->>S: openDispute
            A->>S: resolveDispute
            U->>S: withdraw, jei skirta grąža
        end
        V->>S: withdraw
        S-->>V: Skirta mokėjimo dalis
    end
```

1. Užsakovas sukuria darbą: nurodo vykdytoją, arbitrą, pavadinimą, terminą ir
   peržiūros trukmę, o kartu perveda visą įmoką.
2. Kol vykdytojas nepriėmė darbo, užsakovas gali jį atšaukti ir susigrąžinti įmoką.
3. Vykdytojas priima darbą ir iki termino pateikia rezultato maišą.
4. Užsakovas patvirtina rezultatą arba per peržiūros laiką pradeda ginčą.
5. Ginče arbitras nusprendžia, kiek wei tenka vykdytojui; likutis – užsakovui.
6. Kiekvienas gavėjas savo dalį atsiima atskiru `withdraw`.

Ginčą gali pradėti ir vykdytojas. Terminas tikrinamas pagal bloko laiką:
darbo priėmimas ir pateikimas leidžiami iki termino imtinai. Po jo užsakovas gali
susigrąžinti nebaigto darbo įmoką. Jei užsakovas nereaguoja į pateiktą rezultatą,
pasibaigus peržiūros terminui vykdytojas gali pareikalauti mokėjimo.

## 3. Būsenos

```mermaid
stateDiagram-v2
    [*] --> Funded: createJob
    Funded --> InProgress: acceptJob
    Funded --> Cancelled: cancelJob
    InProgress --> Submitted: submitWork
    InProgress --> Cancelled: refundExpiredJob
    Submitted --> Completed: approveWork / claimAfterDeadline
    Submitted --> Disputed: openDispute
    Disputed --> Resolved: resolveDispute
    Completed --> [*]
    Cancelled --> [*]
    Resolved --> [*]
```

`Completed`, `Cancelled` ir `Resolved` yra galutinės būsenos. Užbaigus darbą
įmoka perkeliama iš `totalLocked` į asmeninius `balances`; iš jų lėšos atsiimamos.

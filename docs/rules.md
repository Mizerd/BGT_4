# Terminai ir ginčai

Laikas tikrinamas pagal transakcijos bloko `timestamp`, sekundėmis.
Terminui pasibaigus veiksmą vis tiek turi iškviesti dalyvis; sutartis pati transakcijų nesiunčia.

| Etapas | Iki termino imtinai | Po termino |
|---|---|---|
| Darbo pateikimas | Vykdytojas gali priimti ir pateikti darbą. | Užsakovas gali susigrąžinti priimto, nepateikto darbo įmoką. |
| Rezultato peržiūra | Abi šalys gali pradėti ginčą. | Vykdytojas gali atlaisvinti visą mokėjimą. |
| Ginčas: 7 dienos nuo pradžios | Tik arbitras gali pasirinkti paskirstymą. | Bet kuri darbo šalis gali iškviesti `expireDispute`. |

Nepriimtą darbą užsakovas gali atšaukti bet kada. Pateiktą darbą jis gali patvirtinti
ir po peržiūros termino, jeigu dar nepradėtas ginčas ar neatlaisvintas mokėjimas.

Vykdytojas bet kurioje nebaigtoje būsenoje (`Funded`, `InProgress`, `Submitted`,
`Disputed`) gali iškviesti `refundClient` ir grąžinti visą įmoką užsakovui.
Terminai šiam veiksmui netaikomi: vykdytojas atsisako tik savo teisės į mokėjimą.
Darbas baigiamas būsena `Cancelled`, išsiunčiamas `ClientRefunded`. Taip užsakovui
nereikia laukti darbo termino, kai vykdytojas jau žino, kad darbo neatliks.

Arbitrui neatsakius, įmoka padalijama pusiau. Nelyginės sumos papildomas 1 wei
atitenka užsakovui. Pavyzdžiui, iš 101 wei vykdytojui skiriama 50 wei,
užsakovui – 51 wei. Tai iš anksto sutarta neveikimo taisyklė, ne darbo kokybės vertinimas.
Abi šalys gali ja pasinaudoti, bet negali pasirinkti kito paskirstymo.

Po arbitro sprendimo išsiunčiamas `DisputeResolved`, po neveikimo taisyklės –
`DisputeExpired`. Abu keliai užbaigia darbą būsena `Resolved`. Lėšos tik
priskiriamos `balances`; kiekvienas gavėjas jas atsiima atskiru `withdraw`.

`Completed`, `Cancelled` ir `Resolved` yra galutinės būsenos. Kito darbo taisyklės
ar pinigai nesikeičia. Priverstinai į sutartį pervestas papildomas ETH nesukuria
darbo ar teisės jį atsiimti.

## Darbų sąrašas

`getJobs(offset, limit)` grąžina iki 50 darbų vienu skaitymu. `limit` turi būti
1–50; pasiekus sąrašo pabaigą grąžinamas tuščias masyvas. Darbai pateikiami
sukūrimo tvarka, grąžintos eilutės ID yra `offset + eilutės indeksas`.
Viešai matomi visi dalyviai, sumos, pavadinimai ir pateiktos maišos.

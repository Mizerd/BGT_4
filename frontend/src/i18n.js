const LT = {
  // States, roles and actions
  Funded: 'Finansuota',
  'In progress': 'Vykdoma',
  Delivered: 'Pristatyta',
  Completed: 'Užbaigta',
  Cancelled: 'Atšaukta',
  Disputed: 'Ginčas',
  Resolved: 'Išspręsta',
  Accepted: 'Priimta',
  'Paid out': 'Išmokėta',
  Client: 'Užsakovas',
  Freelancer: 'Vykdytojas',
  Arbitrator: 'Arbitras',
  'No role': 'Be rolės',
  'Create contract': 'Sukurti sutartį',
  'Accept contract': 'Priimti sutartį',
  'Deliver work': 'Pristatyti darbą',
  'Approve work': 'Patvirtinti darbą',
  'Cancel contract': 'Atšaukti sutartį',
  'Refund client': 'Grąžinti užsakovui',
  'Refund after deadline': 'Grąžinti po termino',
  'Claim payment': 'Atsiimti mokėjimą',
  'Open dispute': 'Pradėti ginčą',
  'Resolve dispute': 'Išspręsti ginčą',
  'Split expired dispute': 'Padalyti pasibaigusį ginčą',
  Withdraw: 'Atsiimti',

  // Contract errors and checks
  'The contract does not exist.': 'Tokios sutarties nėra.',
  'Client, freelancer and arbitrator must be three different addresses.':
    'Užsakovo, vykdytojo ir arbitro adresai turi skirtis.',
  'The title must be 1-120 bytes.': 'Pavadinimas turi būti 1–120 baitų.',
  'The deposit must be more than 0.': 'Įmoka turi būti didesnė už 0.',
  'The delivery deadline must be in the future and within 365 days.':
    'Pristatymo terminas turi būti ateityje ir ne vėliau kaip po 365 dienų.',
  'The review period must be from 1 second to 30 days.':
    'Peržiūros laikotarpis turi būti nuo 1 sekundės iki 30 dienų.',
  'This account is not allowed to do this.': 'Ši paskyra negali atlikti šio veiksmo.',
  'The contract is not in the right state for this action.':
    'Sutarties būsena netinka šiam veiksmui.',
  'The deadline for this action has passed.': 'Šio veiksmo terminas pasibaigė.',
  'The deadline has not been reached yet.': 'Terminas dar nepasibaigė.',
  'The work hash must be a non-zero 32-byte value.': 'Darbo maiša turi būti nenulinė 32 baitų reikšmė.',
  'The freelancer amount is larger than the deposit.': 'Vykdytojo suma didesnė už įmoką.',
  'There is nothing to withdraw.': 'Nėra ką atsiimti.',
  'The ETH transfer failed.': 'ETH pervesti nepavyko.',
  'A withdrawal is already running.': 'Atsiėmimas jau vykdomas.',
  'Invalid page size.': 'Neteisingas puslapio dydis.',
  'TrustEscrow rejected the call ({name}).': 'TrustEscrow atmetė kvietimą ({name}).',
  'TrustEscrow rejected the call.': 'TrustEscrow atmetė kvietimą.',
  'The delivery deadline has passed.': 'Pristatymo terminas pasibaigė.',
  'Refund is available after the delivery deadline.': 'Grąžinti galima po pristatymo termino.',
  'The review period has ended.': 'Peržiūros laikotarpis pasibaigė.',
  'Payment can be claimed after the review deadline.':
    'Mokėjimą galima atsiimti po peržiūros termino.',
  'The 7-day arbitration period has ended.': '7 dienų arbitražo laikotarpis pasibaigė.',
  'Available if the arbitrator does not decide within 7 days.':
    'Galima, jei arbitras nesprendžia per 7 dienas.',
  'Enter a non-zero address (0x + 40 hex characters).':
    'Įveskite nenulinį adresą (0x + 40 hex simbolių).',
  'Client, freelancer and arbitrator must be different addresses.':
    'Užsakovo, vykdytojo ir arbitro adresai turi skirtis.',
  'The deposit must be more than 0 and less than 2^96 wei.':
    'Įmoka turi būti didesnė už 0 ir mažesnė už 2^96 wei.',
  'Choose a time after the current chain time and within 365 days.':
    'Pasirinkite laiką po dabartinio grandinės laiko, ne vėliau kaip po 365 dienų.',
  'Use 1 to 2592000 seconds (30 days).': 'Nuo 1 iki 2592000 sekundžių (30 dienų).',
  'Enter an ETH amount like 0.5 (max 18 decimals).':
    'Įveskite ETH sumą, pvz. 0.5 (iki 18 skaitmenų po kablelio).',
  'Rejected in MetaMask.': 'Atmesta MetaMask.',
  'MetaMask has not given this site access to this account or network. Use Edit connection.':
    'MetaMask nesuteikė šiai svetainei prieigos prie šios paskyros ar tinklo. Spauskite „Keisti prisijungimą“.',
  'MetaMask has not given this site access to this account. Use Edit connection.':
    'MetaMask nesuteikė šiai svetainei prieigos prie šios paskyros. Spauskite „Keisti prisijungimą“.',
  'The transaction was cancelled in MetaMask.': 'Transakcija atšaukta MetaMask.',
  'Not enough ETH for the amount and gas.': 'Nepakanka ETH sumai ir mokesčiui.',
  'The call failed without a reason from TrustEscrow{detail}. If Hardhat was restarted, run npm run deploy:local, reload the page and clear MetaMask activity data.':
    'Kvietimas nepavyko, TrustEscrow priežasties negrąžino{detail}. Jei Hardhat paleistas iš naujo, įvykdykite npm run deploy:local, perkraukite puslapį ir išvalykite MetaMask veiklos duomenis.',
  'Escrow not deployed on this network any more (was the node restarted?). Run npm run deploy:local and reload the page.':
    'TrustEscrow šiame tinkle nebėra (ar mazgas paleistas iš naujo?). Įvykdykite npm run deploy:local ir perkraukite puslapį.',

  // Page
  'confirm in MetaMask': 'patvirtinkite MetaMask',
  pending: 'laukiama',
  confirmed: 'patvirtinta',
  rejected: 'atmesta',
  failed: 'nepavyko',
  'Your deposit is locked in the TrustEscrow escrow until the work is approved, refunded or a dispute is settled.':
    'Įmoka laikoma TrustEscrow, kol darbas patvirtinamas, lėšos grąžinamos arba išsprendžiamas ginčas.',
  "Delivering is a required step: it records a fingerprint of your work on-chain and starts the client's review period. The file stays on this device; only its SHA-256 fingerprint goes on-chain, as proof of what you delivered.":
    'Pristatymas – privalomas žingsnis: grandinėje įrašomas darbo piršto atspaudas ir pradedamas užsakovo peržiūros laikotarpis. Failas lieka šiame įrenginyje; į grandinę patenka tik jo SHA-256 atspaudas kaip įrodymas, ką pristatėte.',
  'Split the deposit between the freelancer and the client. Both receive their part as credit they can withdraw.':
    'Padalykite įmoką tarp vykdytojo ir užsakovo. Abu savo dalį gauna kaip kreditą, kurį gali atsiimti.',
  Copy: 'Kopijuoti',
  Copied: 'Nukopijuota',
  'Copy hash of {name}': 'Kopijuoti „{name}“ maišą',
  ' in block {block}': ' bloke {block}',
  'Switch to {name}': 'Perjungti į {name}',
  'Account {address}, copy address': 'Paskyra {address}, kopijuoti adresą',
  'Edit connection': 'Keisti prisijungimą',
  'Connect MetaMask': 'Prijungti MetaMask',
  'Unsupported network ({id})': 'Nepalaikomas tinklas ({id})',
  'MetaMask was not found. Install the MetaMask extension and reload this page.':
    'MetaMask nerastas. Įdiekite MetaMask plėtinį ir perkraukite puslapį.',
  'Loading...': 'Įkeliama...',
  Contracts: 'Sutartys',
  Activity: 'Veikla',
  Views: 'Rodiniai',
  'Escrow credit': 'Atsiimamas kreditas',
  'Wallet balance': 'Piniginės likutis',
  'Not connected': 'Neprisijungta',
  'Connect MetaMask to create contracts or act on them.':
    'Prijunkite MetaMask, kad galėtumėte kurti sutartis ir jas vykdyti.',
  Connect: 'Prijungti',
  'New contract': 'Nauja sutartis',
  Balance: 'Likutis',
  locked: 'užrakinta',
  'to withdraw': 'galima atsiimti',
  Escrow: 'Escrow',
  'Copy escrow address': 'Kopijuoti escrow adresą',
  'Chain time': 'Grandinės laikas',
  block: 'blokas',
  'Contract #{id}': 'Sutartis #{id}',
  'Contract #{id} details': 'Sutarties #{id} informacija',
  'You have no role in any contract.': 'Neturite rolės jokioje sutartyje.',
  'No contracts yet.': 'Sutarčių dar nėra.',
  'Show contracts': 'Rodyti sutartis',
  'All contracts': 'Visos sutartys',
  'My contracts': 'Mano sutartys',
  'Show all actions': 'Rodyti visus veiksmus',
  'No transactions yet. Every transaction you send from this page is listed here with its full hash.':
    'Transakcijų dar nėra. Kiekviena iš šio puslapio išsiųsta transakcija rodoma čia su visa maiša.',
  'Open a hash on Etherscan to check it.': 'Maišą galima patikrinti Etherscan.',
  'Hardhat Local has no block explorer, so copy the hash instead.':
    'Hardhat Local neturi blokų naršyklės, todėl maišą nukopijuokite.',
  'Newest first.': 'Naujausios viršuje.',
  'The list is cleared when the page reloads.': 'Perkrovus puslapį sąrašas išvalomas.',
  'Copy all transaction hashes': 'Kopijuoti visas transakcijų maišas',
  'Copy all': 'Kopijuoti visas',
  you: 'jūs',
  'Your role': 'Jūsų rolė',
  Deposit: 'Įmoka',
  'Delivery deadline': 'Pristatymo terminas',
  'Review period': 'Peržiūros laikotarpis',
  'Review deadline': 'Peržiūros terminas',
  'Arbitration deadline': 'Arbitražo terminas',
  'Work hash': 'Darbo maiša',
  Progress: 'Eiga',
  'Check a file against the work hash': 'Patikrinti failą pagal darbo maišą',
  'Could not read the escrow: {text}': 'Nepavyko nuskaityti TrustEscrow: {text}',
  Title: 'Pavadinimas',
  '{n}/120 bytes': '{n}/120 baitų',
  'Freelancer address': 'Vykdytojo adresas',
  'Arbitrator address': 'Arbitro adresas',
  'Deposit (ETH)': 'Įmoka (ETH)',
  'Delivery deadline (your local time)': 'Pristatymo terminas (jūsų vietos laiku)',
  'Review period (seconds)': 'Peržiūros laikotarpis (sekundėmis)',
  'Delivered file': 'Pristatomas failas',
  'Hashed in your browser. The file is never uploaded.':
    'Maiša skaičiuojama naršyklėje. Failas niekur neįkeliamas.',
  'Work hash (SHA-256 fingerprint, bytes32)': 'Darbo maiša (SHA-256 atspaudas, bytes32)',
  'Filled in from the file, or paste a 0x hash you made yourself.':
    'Užpildoma iš failo arba įklijuokite savo 0x maišą.',
  'Amount for the freelancer (ETH)': 'Suma vykdytojui (ETH)',
  'Deposit {amount} ETH; the rest goes to the client.':
    'Įmoka {amount} ETH; likutis atitenka užsakovui.',
  Cancel: 'Atšaukti',
  'Enter a non-zero 32-byte hex value (0x + 64 characters).':
    'Įveskite nenulinę 32 baitų hex reikšmę (0x + 64 simboliai).',
  'The amount is larger than the deposit.': 'Suma didesnė už įmoką.',
  'Confirm the transaction in MetaMask.': 'Patvirtinkite transakciją MetaMask.',
  '{text} Your input is kept, you can try again.':
    '{text} Įvesti duomenys išsaugoti, galite bandyti dar kartą.',
  'Invalid amount.': 'Neteisinga suma.',
  'Freelancer gets {a} ETH, client gets {b} ETH.': 'Vykdytojas gauna {a} ETH, užsakovas – {b} ETH.',
  'Hashing...': 'Skaičiuojama maiša...',
  'The file matches the work hash.': 'Failas atitinka darbo maišą.',
  'The file does not match the work hash.': 'Failas neatitinka darbo maišos.',
  'Copying failed. Select the text and copy it by hand.':
    'Nukopijuoti nepavyko. Pažymėkite tekstą ir nukopijuokite ranka.',
  'Copied to the clipboard.': 'Nukopijuota į iškarpinę.',
  'This network is not supported. Switch MetaMask to Hardhat Local or Sepolia.':
    'Šis tinklas nepalaikomas. MetaMask perjunkite į Hardhat Local arba Sepolia.',
  Language: 'Kalba',
  'Dark theme': 'Tamsi tema',
  'Light theme': 'Šviesi tema',
  '{d} ago': 'prieš {d}',
  'in {d}': 'po {d}',
};

const storage = globalThis.document ? localStorage : null;
const browserLang = globalThis.document && navigator.language.startsWith('lt') ? 'lt' : 'en';
let lang = storage?.getItem('lang') ?? browserLang;

export const LANGS = ['en', 'lt'];
export const getLang = () => lang;

export function setLang(value) {
  lang = value === 'lt' ? 'lt' : 'en';
  storage?.setItem('lang', lang);
  if (globalThis.document) document.documentElement.lang = lang;
}

export function t(text, values = {}) {
  const template = lang === 'lt' ? (LT[text] ?? text) : text;
  return template.replace(/\{(\w+)\}/g, (match, key) => (key in values ? values[key] : match));
}

export const hasTranslation = (text) => text in LT;

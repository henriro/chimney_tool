# Hinnanguline püsirežiimi mudel

See on läbipaistev füüsikaline lähendus katsetamiseks, mitte täielik EN 13384 teostus. Tulemusi tuleb võrrelda sõltumatu korstnaarvutusega enne nende kasutamist paigalduse dimensioneerimiseks.

## Sisendid ja ühikud

Kõik arvutused SI-ühikutes. Kasutajaliides teisendab mm meetriteks ja g/s kg/s-ks. Seadme temperatuur on suitsuväljundis, mitte mõõtesektsiooni temperatuuritõus. Võimsus on kirjeldav; arvutus ei tuleta massivoolu kilovattidest.

## Valemid

- Ideaalse gaasi tihedus: `rho = p / (287.05 * (T_C + 273.15))`.
- Üleslükkerõhk: `g * (rho_outside - rho_gas) * delta_h`, `g = 9.80665 m/s²`.
- Kiirus: `v = mass_flow / (rho * pi * D²/4)`.
- Darcy–Weisbach: `delta_p = f * L/D * rho * v²/2`.
- Sutherlandi viskoossus: `1.716e-5 * (T/273.15)^1.5 * (273.15+111)/(T+111)`.
- Laminaarne Darcy tegur: `64/Re` kuni Re=2300.
- Turbulentne Haalandi lähend: `f = [-1.8 log10((epsilon/D/3.7)^1.11 + 6.9/Re)]^-2` alates Re=4000.
- Üleminekuvahemikus ühendatakse tegurid lineaarselt. See on lihtsustus.
- Kohtkadu: `K * rho * v²/2`, detaili väljundi kiirusrõhul.
- Soojuskadu: `T_out = T_ambient + (T_in-T_ambient)*exp(-U_prime*L/(mass_flow*cp))`.

Temperatuuri, tihedust ja rõhku integreeritakse kuni 5 cm sammuga. Põlvede arvutus kasutab tegelikku kaarepikkust, 3D-asukoht ringkaare geomeetriat. Välisõhu võrdlustihedus on kõikide lõikude juures sama. Ruumi alarõhk lahutatakse lõpus üks kord. Tuule, hoone korstnaefekti ja põlemisõhu sissevoolutee dünaamikat ei lahendata.

## Muudetavad näidise eeldused

- Soojustatud toru `U_prime = 0.35 W/(m K)`.
- Soojustamata ühendustoru `U_prime = 1.8 W/(m K)`.
- Põlv `K = 0.3`; pöörav kolmik `K = 1.5`; üleminek `K = 0.15`; vaba väljavool `K = 1`.
- Karedus `0.05 mm`; erisoojus `1080 J/(kg K)`.

Need väärtused ei ole ühegi tootja deklareeritud tooteomadused. Soojusläbivus sisaldab kogu detaili lineaarset soojuskadu ning tuleb kohandada konstruktsiooni järgi. 3D-mudeli soojustuse paksus muudab toru välismõõtu, kuid U_prime on iseseisev sisend. Kahe ühendatud detaili soojustuse paksus ei määra nende mehaanilist ühendatavust.

## Kõrguse otsing

Muudetav lõik peab olema viimane üles suunatud vertikaalne sirge; selle järel võib olla lõpetus. Otsing skannib lõigu pikkusi 0.05–20 m 0.1 m sammuga ja täpsustab esimese sihttõmmet ületava vahemiku 18 poolitusega. Tulemuse pikkus ümardatakse 0.01 m üles. Esitusresolutsioon ei ole arvutuse füüsiline täpsus. Jahtumise tõttu ei eeldata kogu vahemiku monotoonsust. Kitsas lokaalne sihiületus skannimissammude vahel võib jääda leidmata.

Tulemus eristab ülemise lõigu pikkust, vertikaalset kõrgust seadme väljundist suudmeni ning suudme kõrgust põrandast. Katuse, katuseharja ja ümbritsevate objektidega seotud nõuded on eraldi kontroll.

## Andmeallikad

- [Dovre 40CBS/V2, tehniliste andmete ingliskeelne lehekülg 18 (PDF lk 44)](https://www.dovrepeisen.no/Documents/03_28349_000%20-%2040CBS_V2%20NL-EN-FR-DE-ES-IT-NO.pdf#page=44): 6 kW, 125 mm, 7.3 g/s, väljundis 270 °C, tabeli miinimum 11 Pa. Juhendi tavaolukorra ideaalvahemik 15–20 Pa. Näidise muudetav siht on 15 Pa.
- [Varasem Dovre 40CBS, ingliskeelne lk 16 (PDF lk 42)](https://www.dovrepeisen.no/Documents/VEdovner/40-45/dovre-40cbs-monteringsanvisning.pdf#page=42): 6 kW, 125 mm, 6.4 g/s, väljundis 384 °C, tabeli miinimum 11 Pa.
- [Tootja praegune tooteleht](https://dovrefire.com/product/40cbs/) näitab rõhu real väärtust 12. Eri redaktsioonide andmeid tuleb tegeliku seadme valimisel kinnitada.
- [NIST TN 2206 — Pressure losses of fluid flow through pipe fittings](https://nvlpubs.nist.gov/nistpubs/TechnicalNotes/NIST.TN.2206.pdf).
- [ASHRAE, Duct Design](https://handbook.ashrae.org/Handbooks/F21/SI/f21_ch21/F21_Ch21_si.aspx): Darcy–Weisbach ja liitmike kiirusrõhu viited. Need allikad toetavad rõhukao valemite kasutamist, mitte näidise K-väärtuste tootesobivust.

## Kontroll

Automaatkontrollid hõlmavad isotermaalse samba analüütilist üleslükkerõhku, horisontaalse lõigu null-üleslüket, eksponentsiaalse jahtumise täpset lahendit, kohtkao ja ruumi alarõhu bilanssi, hõõrdeteguri üleminekuid, kõrguse otsingu analüütilist kontrolli ning 3D-ühenduste ja projektifailide valideerimist.

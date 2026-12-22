# Korstnalabor

Interaktiivne metallkorstna ja suitsutoru 3D katsetuskeskkond. Muuda toruteed, läbimõõte, kütteseadet ja katuse räästa ulatust; vaata hinnangulist tõmmet ning otsi vajalikku vertikaalset kõrgust.

## Käivitamine

Vajalik Node.js 22.12+ (soovitatav Node 24) ja pnpm 11.25.0.

```sh
pnpm install
pnpm dev
```

PowerShellis võib kasutada `pnpm.cmd install` ja `pnpm.cmd dev`. Ava terminalis näidatud kohalik aadress, vaikimisi `http://127.0.0.1:5173`.

```sh
pnpm test
pnpm build
pnpm preview
```

## Esimene versioon

- React + TypeScript + Vite, Three.js + React Three Fiber.
- Muudetav põrand, sein, viilkatus ja räästas (0–3000 mm).
- Hoone paneelis paigaldusseina valik: mõlemad räästaseinad ja mõlemad viiluseinad. Kamin ja ühendatud torutee liiguvad koos; asukohta saab muuta mööda seina ning seina keskele taastada.
- Valitavad torudetailid: sirge, põlv, kolmik, üleminek ja lõpetus. Põlve tasandi pööre võimaldab 3D-suunamuutusi.
- Läbimõõt, pikkus, soojustuse välismõõt, lineaarne soojusläbivus ja kohtkaotegur detaili kaupa.
- Dovre 40CBS/V2 ning varasema 40CBS näidisandmed; vahetatav/käsitsi sisestatav seade.
- Tõmme ahju ühenduskohas, rõhubilanss, detailide kaod, temperatuur ning kõrguse graafik.
- Viimase vertikaalse lõigu kõrguse otsing ja läbipaistev 3D-eelvaade enne rakendamist.
- Tagasivõtmine, brauseri automaatsalvestus, kuni 8 varianti, võrdlus samades keskkonnatingimustes ning valideeritavad JSON-projektifailid.
- Geomeetrilised tähelepanekud katuse/räästa lõikumise korral.

### Paigutamine otsaseinale

Vali **Hoone → Kamina ja korstna paigutus → Paigaldussein → Viilusein · vasakul/paremal**. Väljaga **Asukoht seina keskkohast** või liuguriga saad kogu lahendust mööda seina nihutada. Nullkoht on viiluseinal katuseharja teljel. Suund vasakule/paremale on antud väljast valitud seina poole vaadates. Seinavahetus säilitab olemasolevad torupikkused ja põlved; katuse ning räästaga lõikumist kontrollitakse uues asukohas.

Varasemad projektifailid ja brauseri salvestused avanevad automaatselt senise räästaseina paigutusega.

**Hoone → Seinaläbiviik**. Kõrguse või külgnihke muutmine ühendab kamina väliskolmikuga automaatselt. Vajadusel tekib sisemine põlvedega kaldlõik. Käsitsi koostatud ühenduse saab taastada samas paneelis.

**Paigaldus ja tuleohutus** kuvab kinnituste ja kondensaadikoguja kavandi ning võrdleb mudelit sisestatud tootjapiiridega. **Komponentide nimekiri** sisaldab mudeli detaile ja tarvikuid ning võimaldab CSV eksporti.

## Arvutuse ulatus

Hinnanguline soojenenud süsteemi püsirežiimi mudel: üleslükkerõhk, Darcy–Weisbachi hõõrdumine, liitmike kohtkaod ja eksponentsiaalne jahtumine. Üldiste detailide takistustegurid ja soojuskaod on muudetavad eeldused. See versioon ei ole täielik EN 13384 arvutus ega paigalduse vastavustõend. Tootepõhised läbiviigud, ohutuskujad, suudmekõrguse nõuded ja kinnitused on järgmine etapp.

- [Kokkulepitud eesmärk ja järgmised etapid](docs/PROJECT.md)
- [Valemid, eeldused, allikad ja kontroll](docs/CALCULATION.md)

## Projekti ehitus

```text
src/model.ts          projektiskeem, torutee geomeetria, failide valideerimine
src/physics.ts        sõltumatu arvutusmootor ja kõrguse otsing
src/physics.test.ts   analüütilised ja piirjuhtumite kontrollid
src/Scene.tsx         3D-keskkond
src/App.tsx           eestikeelne kasutajaliides ja projektide haldus
```

Esimene versioon töötab kohalikult. Arvutused ja projektifailid ei vaja serverit. Avaldamist ega kasutajakontosid ei ole seadistatud.

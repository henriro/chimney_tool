# Korstnalabor

## Kokkulepitud eesmärk

Isiklik brauseris töötav 3D katsetuskeskkond Eesti turul kasutatava puukütteseadme, metallist ühendustoru ja soojustatud väliskorstna kombinatsiooni uurimiseks. Peamine tulemus on hinnanguline tõmme kütteseadme ühenduskohas ja valitud sihttõmbe saavutamiseks vajalik kõrgus. Dovre 40CBS on vahetatav näidisseade, mitte lukustatud valik.

## Kasutusvoog

- Alusta muudetavast näidislahendusest või tühjast toruteest.
- Muuda põrandat, seina, seina paksust, viilkatuse kallet ja eriti räästa ulatust.
- Esmane paigutus: ahjust läbi seina ja välisseinal üles.
- Paigaldusseina saab vahetada mõlema räästaseina ja mõlema katuseviilu all oleva otsaseina vahel. Kamin ja kogu ühendatud torutee pööratakse/nihutatakse koos. Asukohta saab muuta mööda seina, nullkoht on seina keskel.
- Vali ja muuda ühendatud torulõike, põlvi, kolmikuid ning läbimõõte. Üldised detailid ei ole tootja kataloog.
- Vaata kohe tõmmet, rõhukadusid ja torutee vertikaalset kõrgust.
- Otsi ülemise korstnaosa vajalik kõrgus, vaata eelvaadet, rakenda soovi korral.
- Salvesta ja võrdle variante samades keskkonnatingimustes. Impordi ja ekspordi versioonitud projektifaili.

## Tehniline lahendus

React + TypeScript + Vite; Three.js / React Three Fiber 3D jaoks. Ühine mõõtudega projektimudel toidab nii geomeetriat kui ka sõltumatut arvutusmootorit. Kõik esimese versiooni arvutused ja salvestamine toimuvad lokaalselt brauseris. Kontosid ega serveriandmebaasi ei ole.

## Esimese versiooni piirid

Püsirežiimi hinnanguline 1D arvutus; mõõdetava massivooluga töötav soojenenud kütteseade. Külmkäivitus, tuule ruumiline simulatsioon, põlemise mudel ja tootepõhine paigaldusvastavus ei ole esimeses arvutusmootoris. Üldiste liitmike takistustegurid ja lineaarne soojusläbivus on muudetavad eeldused.

Tootepõhised läbiviigu-, ohutuskuja- ja kinnitusreeglid lisatakse kontrollitud juhendite põhjal. Geomeetriline kokkupõrge ei ole tuleohutuse tõend. EVS-EN 13384 täielikku vastavust ei deklareerita ilma meetodi tervikliku rakenduse ning sõltumatu kontrollita.

## Järgmised etapid

1. Kontrollida arvutust sõltumatu korstnaarvutuse ja tegelike andmetega.
2. Lisada tootjakataloogid, tegelikud paigalduspikkused ja lubatud ühendused.
3. Lisada tootepõhised läbiviigud, kinnitused ja ohutuskujad koos allikaversioonidega.
4. Vajaduse korral avaldada veebis ja lisada jagatavad projektid.

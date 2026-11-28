# Zonas de Conversaciones (C7, ADR-268): región -> provincias -> ciudades. Genera el INSERT de private.place_zone (`python3 scripts/place-zones.py sql`) y los nombres que sugiere el campo Zona (`... ts`, en $lib/zones.ts).
import unicodedata, json, sys
REGIONS = {
 'cataluna': ['Cataluña','Catalunya','Catalonia','Catalogne'],
 'valencia_c': ['Comunitat Valenciana','Comunidad Valenciana','País Valencià','Valencian Community'],
 'euskadi': ['Euskadi','País Vasco','Pays basque','Basque Country'],
 'navarra': ['Navarra','Nafarroa','Navarre'],
 'baleares': ['Illes Balears','Islas Baleares','Baleares','Balears'],
 'aragon': ['Aragón','Aragó'],
 'madrid_c': ['Comunidad de Madrid','Madrid (comunidad)'],
 'andalucia': ['Andalucía','Andalusia'],
 'galicia': ['Galicia','Galiza'],
 'cyl': ['Castilla y León','Castella i Lleó'],
 'clm': ['Castilla-La Mancha','Castella-la Manxa'],
 'extremadura': ['Extremadura'],
 'murcia_c': ['Región de Murcia','Murcia (región)'],
 'asturias': ['Asturias','Asturies'],
 'cantabria': ['Cantabria'],
 'rioja': ['La Rioja'],
 'canarias': ['Canarias','Islas Canarias','Canàries'],
 'occitanie': ['Occitanie','Occitània','Occitania'],
 'idf': ['Île-de-France','Illa de França'],
}
# province: (region, [names...], [cities...])
PROVINCES = {
 'barcelona': ('cataluna', ['Barcelona'], ['Barcelona','Badalona',"L'Hospitalet de Llobregat",'Terrassa','Sabadell','Mataró','Granollers','Manresa','Vic','Igualada','Vilanova i la Geltrú','Sant Cugat del Vallès','Cornellà de Llobregat','Viladecans','Castelldefels','Sitges','Martorell','Berga','Mollet del Vallès','Rubí','Santa Coloma de Gramenet','El Prat de Llobregat','Sant Boi de Llobregat','Cerdanyola del Vallès','Vilafranca del Penedès','Sant Feliu de Llobregat','Esplugues de Llobregat','Gavà','Premià de Mar','Arenys de Mar','Canet de Mar','Calella','Cardedeu','La Garriga','Solsona']),
 'girona': ('cataluna', ['Girona','Gerona'], ['Girona','Salt','Figueres','Olot','Blanes','Lloret de Mar','Palafrugell','Banyoles','Ripoll','Puigcerdà','Sant Feliu de Guíxols','La Bisbal d\'Empordà','Palamós','Roses','Torroella de Montgrí']),
 'lleida': ('cataluna', ['Lleida','Lérida'], ['Lleida','Tàrrega','Balaguer','Mollerussa','Cervera','La Seu d\'Urgell','Tremp','Sort','Vielha','Agramunt','Guissona']),
 'tarragona': ('cataluna', ['Tarragona'], ['Tarragona','Reus','Tortosa','Valls','El Vendrell','Amposta','Cambrils','Salou','Montblanc','Falset','Móra d\'Ebre','Deltebre']),
 'valencia_p': ('valencia_c', ['València','Valencia'], ['València','Gandia','Sagunt','Torrent','Alzira','Xàtiva','Ontinyent','Paterna','Burjassot','Llíria','Sueca','Cullera','Quart de Poblet']),
 'alacant': ('valencia_c', ['Alacant','Alicante'], ['Alacant','Elx','Alcoi','Dénia','Benidorm','Elda','Petrer','Orihuela','Torrevieja','Villena','Xàbia','Altea','La Vila Joiosa']),
 'castello': ('valencia_c', ['Castelló','Castellón'], ['Castelló de la Plana','Vila-real','Borriana','Vinaròs','Benicarló','Onda','Morella']),
 'bizkaia': ('euskadi', ['Bizkaia','Vizcaya'], ['Bilbao','Getxo','Barakaldo','Basauri','Durango','Portugalete','Leioa','Gernika']),
 'gipuzkoa': ('euskadi', ['Gipuzkoa','Guipúzcoa'], ['Donostia','San Sebastián','Tolosa','Irun','Errenteria','Eibar','Zarautz','Hernani','Arrasate','Azpeitia','Beasain']),
 'araba': ('euskadi', ['Araba','Álava'], ['Vitoria-Gasteiz','Vitoria','Gasteiz','Llodio']),
 'navarra_p': ('navarra', ['Navarra'], ['Pamplona','Iruña','Tudela','Estella','Lizarra','Burlada','Tafalla']),
 'baleares_p': ('baleares', ['Illes Balears'], ['Palma','Manacor','Inca','Maó','Mahón','Ciutadella','Eivissa','Ibiza','Sóller','Pollença','Felanitx']),
 'zaragoza': ('aragon', ['Zaragoza','Saragossa'], ['Zaragoza','Calatayud','Ejea de los Caballeros','Tarazona','Caspe']),
 'huesca': ('aragon', ['Huesca','Osca'], ['Huesca','Jaca','Barbastro','Monzón','Fraga']),
 'teruel': ('aragon', ['Teruel','Terol'], ['Teruel','Alcañiz']),
 'madrid_p': ('madrid_c', ['Madrid'], ['Madrid','Alcalá de Henares','Getafe','Móstoles','Leganés','Fuenlabrada','Alcobendas','Alcorcón','Torrejón de Ardoz','Las Rozas','Pozuelo de Alarcón','Majadahonda','Collado Villalba','Aranjuez','San Lorenzo de El Escorial']),
 'sevilla': ('andalucia', ['Sevilla'], ['Sevilla','Dos Hermanas','Alcalá de Guadaíra','Écija','Utrera']),
 'malaga': ('andalucia', ['Málaga'], ['Málaga','Marbella','Ronda','Antequera','Fuengirola','Torremolinos','Vélez-Málaga']),
 'granada': ('andalucia', ['Granada'], ['Granada','Motril','Guadix','Loja']),
 'cordoba': ('andalucia', ['Córdoba'], ['Córdoba','Lucena','Puente Genil']),
 'cadiz': ('andalucia', ['Cádiz'], ['Cádiz','Jerez de la Frontera','Algeciras','San Fernando','El Puerto de Santa María']),
 'almeria': ('andalucia', ['Almería'], ['Almería','Roquetas de Mar','El Ejido']),
 'huelva': ('andalucia', ['Huelva'], ['Huelva']),
 'jaen': ('andalucia', ['Jaén'], ['Jaén','Linares','Úbeda','Baeza']),
 'coruna': ('galicia', ['A Coruña','La Coruña'], ['A Coruña','Santiago de Compostela','Ferrol','Carballo']),
 'pontevedra': ('galicia', ['Pontevedra'], ['Pontevedra','Vigo','Vilagarcía de Arousa','Cangas']),
 'lugo': ('galicia', ['Lugo'], ['Lugo','Monforte de Lemos']),
 'ourense': ('galicia', ['Ourense','Orense'], ['Ourense']),
 'valladolid': ('cyl', ['Valladolid'], ['Valladolid','Medina del Campo']),
 'burgos': ('cyl', ['Burgos'], ['Burgos','Aranda de Duero','Miranda de Ebro']),
 'leon': ('cyl', ['León'], ['León','Ponferrada','Astorga']),
 'salamanca': ('cyl', ['Salamanca'], ['Salamanca']),
 'segovia': ('cyl', ['Segovia'], ['Segovia']),
 'avila': ('cyl', ['Ávila'], ['Ávila']),
 'soria': ('cyl', ['Soria'], ['Soria']),
 'palencia': ('cyl', ['Palencia'], ['Palencia']),
 'zamora': ('cyl', ['Zamora'], ['Zamora']),
 'toledo': ('clm', ['Toledo'], ['Toledo','Talavera de la Reina']),
 'ciudad_real': ('clm', ['Ciudad Real'], ['Ciudad Real','Almagro','Puertollano']),
 'cuenca': ('clm', ['Cuenca'], ['Cuenca']),
 'guadalajara': ('clm', ['Guadalajara'], ['Guadalajara']),
 'albacete': ('clm', ['Albacete'], ['Albacete']),
 'badajoz': ('extremadura', ['Badajoz'], ['Badajoz','Mérida','Almendralejo','Don Benito']),
 'caceres': ('extremadura', ['Cáceres'], ['Cáceres','Plasencia']),
 'murcia_p': ('murcia_c', ['Murcia'], ['Murcia','Cartagena','Lorca','Molina de Segura']),
 'asturias_p': ('asturias', ['Asturias'], ['Oviedo','Gijón','Avilés','Mieres','Langreo']),
 'cantabria_p': ('cantabria', ['Cantabria'], ['Santander','Torrelavega']),
 'rioja_p': ('rioja', ['La Rioja'], ['Logroño','Calahorra','Haro']),
 'las_palmas': ('canarias', ['Las Palmas'], ['Las Palmas de Gran Canaria','Telde','Arrecife','Puerto del Rosario']),
 'tenerife': ('canarias', ['Santa Cruz de Tenerife'], ['Santa Cruz de Tenerife','San Cristóbal de La Laguna','La Laguna','Santa Cruz de La Palma']),
 'haute_garonne': ('occitanie', ['Haute-Garonne'], ['Toulouse','Balma','Blagnac','Colomiers','Ramonville-Saint-Agne']),
 'herault': ('occitanie', ['Hérault'], ['Montpellier','Béziers','Sète']),
 'pyrenees_or': ('occitanie', ['Pyrénées-Orientales','Catalunya Nord'], ['Perpignan','Perpinyà','Prades']),
 'gers': ('occitanie', ['Gers'], ['Auch']),
 'paris': ('idf', ['Paris'], ['Paris','Saint-Denis','Montreuil','Vitry-sur-Seine','Créteil','Nanterre','Boulogne-Billancourt']),
}

def key(s):
    s = unicodedata.normalize('NFD', s.strip().lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return ' '.join(s.replace('’',"'").split())

rows = set()
for p,(reg,pnames,cities) in PROVINCES.items():
    zones = [key(n) for n in pnames] + [key(n) for n in REGIONS[reg]]
    for c in cities:
        for z in zones:
            if z != key(c): rows.add((key(c), z))
mode = sys.argv[1]
if mode == 'sql':
    vals = sorted(rows)
    print('INSERT INTO private.place_zone (city_key, zone_key) VALUES')
    print(',\n'.join("  ('%s', '%s')" % (a.replace("'", "''"), b.replace("'", "''")) for a,b in vals) + ';')
    print('-- %d rows' % len(vals), file=sys.stderr)
else:
    # TS: the names the field suggests, regions first then provinces, display name only.
    names = [v[0] for v in REGIONS.values()] + [v[1][0] for v in PROVINCES.values() if v[0] not in ('idf',)]
    seen=[]; [seen.append(n) for n in names if n not in seen]
    print(json.dumps(seen, ensure_ascii=False))

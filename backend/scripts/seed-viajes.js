require('dotenv').config({ path: require('path').join(__dirname, '../.env') });
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const rooms = [
  'Habitación cuádruple',
  'Habitación triple',
  'Habitación doble',
  'Habitación individual',
];

const office = [
  'Oficina: Av. Felipe Pescador #1101, local exterior de Walmart, entre El Girasol y Telcel.',
  'Horario: lunes a sábado de 10:00 am a 8:00 pm y domingos de 12:00 pm a 8:00 pm.',
  'Llamadas o WhatsApp 6181457975.',
].join('\n');

const roomNote = 'Al decir individual, doble, triple o cuádruple se habla de personas por habitación, no de la cantidad de camas.';

function row(parent, parts, includes, price, description) {
  const title = [parent, ...parts.filter(Boolean)].join(' - ');
  if (title.length > 255) throw new Error(`Título de más de 255: ${title}`);
  if (!Number.isInteger(price) || price <= 0) throw new Error(`Precio inválido en ${title}`);
  return { title, includes, description: description || null, price };
}

function cross(parent, tier, includes, zones, grid) {
  return zones.flatMap((zone, zoneIndex) =>
    rooms.map((room, roomIndex) =>
      row(parent, [tier, zone, room], includes, grid[zoneIndex][roomIndex], `${zone}, ${room}`)
    )
  );
}

function zonesOnly(parent, tier, includes, zones, prices) {
  return zones.map((zone, index) => row(parent, [tier, zone], includes, prices[index], zone));
}

function roomsOnly(parent, tier, includes, prices) {
  return rooms.map((room, index) => row(parent, tier ? [tier, room] : [room], includes, prices[index], room));
}

function one(parent, tier, includes, price, description) {
  return row(parent, [tier], includes, price, description || tier);
}

const premiumIncludes = 'TRANSPORTE, TRASLADOS AL CONCIERTO, BOLETO Y HOSPEDAJE 2 NOCHES';
const comfortIncludes = 'BOLETO Y HOSPEDAJE 2 NOCHES';
const goldIncludes = 'TRANSPORTE TRASLADOS Y BOLETO';
const smartIncludes = 'TRANSPORTE, TRASLADOS Y HOSPEDAJE';
const rideIncludes = 'TRANSPORTE CON TRASLADOS AL CONCIERTO';

const bsbZonesPremium = [
  'NARANJA C SECCION 17-30 (en butaca)',
  'ADMISION GENERAL (de pie)',
  'GNP SECCION 1-10 (en butaca)',
  'BOX ORO ABAJO DE SEECION GNP (En Butaca)',
];

const bsbZonesComfort = [
  'NARANJA C SECCION 17-30 (en butaca)',
  'ZONA GENERAL B (de pie)',
  'GNP SECCION 1-10 (en butaca)',
  'BOX ORO ABAJO DE SEECION GNP (En Butaca)',
];

const bsbGoldZones = ['NARANJA C', 'GENERAL B', 'GNP', 'BOX'];

function bsbChildren(parent) {
  return [
    ...cross(parent, 'PREMIUM', premiumIncludes, bsbZonesPremium, [
      [9000, 9300, 9600, 10600],
      [9000, 9300, 9600, 10600],
      [12400, 12700, 13000, 14000],
      [17000, 17300, 17500, 18500],
    ]),
    ...cross(parent, 'COMFORT', comfortIncludes, bsbZonesComfort, [
      [7700, 8000, 8300, 9300],
      [7700, 8000, 8300, 9300],
      [11100, 11400, 11700, 12700],
      [15600, 15900, 16300, 17300],
    ]),
    ...zonesOnly(parent, 'GOLD', goldIncludes, bsbGoldZones, [7500, 7500, 11200, 15700]),
    ...roomsOnly(parent, 'SMART', smartIncludes, [4400, 4700, 5000, 6000]),
    one(parent, 'RIDE', rideIncludes, 3200),
  ];
}

const bsbShared = [
  'Precios por persona. Elige el paquete que más te convenga.',
  'Sede: Estadio GNP Seguros, antes Foro Sol, Ciudad de México. Solicita el mapa para ver la ubicación de los boletos.',
  'En las secciones numeradas las filas y los asientos son aleatorios: el proveedor los confirma días antes del evento. Solo así se reserva zona numerada.',
  roomNote,
  'La zona Box tuvo un precio preferencial en preventa. Los demás precios se mantienen.',
].join('\n');

const bsbPay = [
  'Aparta con $1,500 en Premium, Comfort y Gold, y con $1,000 en Ride y Smart. El resto a 4 mensualidades:',
  '30 de diciembre, 30 de enero, 28 de febrero y 30 de marzo (liquidación).',
  'Anticipos y abonos no reembolsables.',
].join('\n');

function bsbTrip(title, itinerary) {
  return {
    title,
    includes: 'Paquetes Premium, Comfort, Gold, Smart y Ride al concierto de Backstreet Boys en Ciudad de México. El precio de cada paquete está en sus subproductos.',
    description: `${bsbShared}\n\nItinerario:\n${itinerary}`,
    requirements: bsbPay,
    children: bsbChildren(title),
  };
}

const lmZones = [
  'TERCER NIVEL 3RA o 1RA Base (en butaca)',
  'GENERAL DE PIE',
  'PRIMER NIVEL 3RA y 1RA BASE (sentado)',
  'PLATINO B (en butaca)',
  'PLATINO A (en butaca)',
];

const lmGoldZones = [
  'TERCER NIVEL 3RA o 1RA Base',
  'GENERAL DE PIE',
  'PRIMER NIVEL 3RA y 1RA BASE',
  'PLATINO A',
  'PLATINO B',
];

function concertPackages(parent, premium, comfort, goldPrices, goldZones, smartPrices, ridePrice) {
  return [
    ...cross(parent, 'PREMIUM', premiumIncludes, lmZones, premium),
    ...cross(parent, 'COMFORT', comfortIncludes, lmZones, comfort),
    ...zonesOnly(parent, 'GOLD', goldIncludes, goldZones, goldPrices),
    ...roomsOnly(parent, 'SMART', smartIncludes, smartPrices),
    one(parent, 'RIDE', rideIncludes, ridePrice),
  ];
}

const trips = [
  bsbTrip(
    'Backstreet Boys (CDMX, 16 abr)',
    [
      'Salida de Paseo Durango el viernes 16 de abril a las 8:00 pm.',
      'Llegada al hotel en Ciudad de México el sábado 17 de abril por la mañana. Habitaciones a las 3:00 pm. Más tarde, traslado del hotel al Estadio GNP a quienes ingresen al concierto ese día, y regreso al hotel.',
      'Día libre o traslado al Estadio GNP Seguros, según el día en que ingreses al concierto.',
      'Regreso a Durango el 19 de abril, horario por confirmar: 7:00 pm o medianoche.',
      'Llegada a Durango el 20 de abril.',
    ].join('\n')
  ),
  bsbTrip(
    'Backstreet Boys (CDMX, 19 abr)',
    [
      'Salida de Paseo Durango el lunes 19 de abril a las 8:00 pm.',
      'Llegada al hotel en Ciudad de México el martes 20 de abril por la mañana. Habitaciones a las 3:00 pm. Más tarde, traslado del hotel al Estadio GNP a quienes ingresen al concierto ese día, y regreso al hotel.',
      'Miércoles 21 de abril: día libre o traslado al Estadio GNP Seguros, según el día en que ingreses al concierto.',
      'Regreso a Durango el 22 de abril a las 7:00 pm o a medianoche, horario por confirmar.',
      'Llegada a Durango el 23 de abril.',
    ].join('\n')
  ),
  {
    title: 'Luis Miguel (Monterrey)',
    includes: 'Paquetes Premium, Comfort, Gold, Smart y Ride a Luis Miguel en Monterrey. El precio de cada paquete está en sus subproductos.',
    description: [
      'Paquetes numerados, precios por persona.',
      'Sede: Estadio Walmart Park, Monterrey. Solicita el mapa para ver la ubicación de los boletos.',
      'Si apartas un paquete con boleto, la fecha de ingreso está por confirmar: podría ser el 20 de junio u otra fecha dentro del itinerario.',
      'Itinerario por confirmar. La salida podría ser el 17 o el 18 de junio y el regreso el 20 de junio al finalizar el concierto, o hasta el 21 de junio. Horarios por confirmar. 3 días y 2 noches de hospedaje.',
      roomNote,
    ].join('\n'),
    requirements: [
      'Aparta con $1,500 en Premium, Comfort y Gold, y con $1,000 en Smart y Ride. El resto a 5 mensualidades:',
      '15 de enero, 15 de febrero, 15 de marzo, 30 de abril y 15 de mayo (liquidación).',
      office,
    ].join('\n'),
    children: concertPackages(
      'Luis Miguel (Monterrey)',
      [
        [7000, 7300, 7600, 9500],
        [7500, 7800, 8100, 10000],
        [13500, 13800, 14100, 16000],
        [17000, 17300, 17600, 19500],
        [19500, 19800, 20100, 22000],
      ],
      [
        [6000, 6300, 6600, 8500],
        [6500, 6800, 7100, 19000],
        [12500, 12800, 13100, 15000],
        [16000, 16300, 16600, 18509],
        [18500, 18800, 19100, 21000],
      ],
      [5700, 6200, 12200, 15700, 18200],
      lmGoldZones,
      [4100, 4200, 4300, 4700],
      2500
    ),
  },
  ...['Disneyland California (31 mar)', 'Disneyland California (17 jul)'].map((title) => ({
    title,
    includes: [
      'Vuelo redondo Durango-Tijuana-Durango.',
      'CBX para cruzar de Tijuana a San Diego.',
      'Permiso I-94.',
      '3 noches de hotel cerca del parque e impuestos de hospedaje.',
      'Traslados terrestres a Anaheim, Los Ángeles, parques de Disney y Universal Hollywood Studios.',
      'Equipaje documentado de 25 kg y de mano de 10 kg por persona.',
      'Boleto a Disneyland Park y a Disney California Adventure Park.',
      'Lightning Multipass (acceso rápido, excepto Cars y Star Wars; descargas ilimitadas de Disney PhotoPass).',
      'Boleto a Universal Studios Hollywood.',
      'Tour a Santa Monica y al Paseo de la Fama.',
      'Coordinador de apoyo desde Durango.',
    ].join('\n'),
    description: [
      title.endsWith('31 mar')
        ? 'Fechas: 31 de marzo al 4 de abril (semana de Pascua).'
        : 'Fechas: 17 al 21 de julio (vacaciones de verano).',
      'No incluye gastos personales (alimentos, seguro de asistencia médica, propinas) ni traslados del hotel a los parques de Disney: los hoteles están a 15 o 20 minutos caminando.',
      'Hotel previsto o similar: Hotel Anaheim Astoria Inn, cerca de los parques, o de mejor categoría.',
      'Itinerario:',
      'Día 1. Durango-Tijuana-Los Ángeles-Anaheim. Presentarse en el aeropuerto de Durango con 2 horas de anticipación. El traslado al aeropuerto de Durango es por cuenta propia. En Tijuana se cruza caminando por el CBX a San Diego, tour corto por el Paseo de la Fama y Santa Monica, y noche de hotel en Anaheim.',
      'Días 2 y 3. Un parque por día: Disneyland Park y Disney California Adventure Park. Atracciones: https://disneyland.disney.go.com/es-mx/attractions/',
      'Día 4. Anaheim, Universal Studios Hollywood y por la noche traslado al aeropuerto de Tijuana.',
      'Día 5. Llegada por la mañana a Durango. Fin de los servicios.',
      roomNote,
      'Si viaja un solo adulto con un bebé, la tarifa del adulto aplica como individual.',
    ].join('\n'),
    requirements: [
      'Precios en moneda nacional, por persona.',
      'Bebés de 0 y 1 año viajan gratis.',
      'Menores de 2 años: hasta $6,000 de descuento según la habitación.',
      'Menores de 3 a 9 años: $500 de descuento según la habitación.',
      'A partir de 10 años se paga como adulto.',
      'Para el descuento de menores deben viajar mínimo 2 adultos.',
      'Aparta con $5,000 por persona y liquida hasta 1 mes antes de la salida. Si no se liquida 30 días antes, el viaje queda cancelado.',
      'Anticipos y abonos no reembolsables.',
      'Pasaporte con al menos 6 meses de vigencia después del regreso y visa americana vigente.',
    ].join('\n'),
    children: roomsOnly(title, null, 'Tarifa por persona', [24000, 26000, 28000, 31400]),
  })),
  {
    title: 'Colombia (22 mar)',
    includes: [
      'Vuelos redondos Durango-México-Bogotá-Cartagena-Medellín-México-Durango.',
      'Hospedaje 7 noches en Bogotá, Medellín y Cartagena.',
      '7 desayunos.',
      'Guía de habla hispana en los tours y coordinador desde el inicio.',
      'Traslados aeropuerto-hotel-aeropuerto y entre ciudades.',
      'Maleta documentada de hasta 23 kg, maleta de mano de hasta 10 kg y un artículo personal.',
      'Tours con traslados, entradas e impuestos: Catedral de Sal de Zipaquirá y Guatavita, cerro de Monserrate, city tour en Bogotá (Museo Botero, La Candelaria, la casa de Betty), city tour en Medellín y Comuna 13, Guatapé con la Piedra del Peñol y paseo en barco, chiva rumbera, Castillo de San Felipe, ciudad amurallada, islas del Rosario e isla Barú, y atardecer por la bahía de Cartagena.',
    ].join('\n'),
    description: 'Fechas: 22 al 30 de marzo. Precios por persona según la habitación. No hay tarifa individual en esta salida.',
    requirements: roomNote,
    children: [
      row('Colombia (22 mar)', ['Habitación cuádruple'], 'Tarifa por persona', 36000, 'Habitación cuádruple'),
      row('Colombia (22 mar)', ['Habitación triple'], 'Tarifa por persona', 37000, 'Habitación triple'),
      row('Colombia (22 mar)', ['Habitación doble'], 'Tarifa por persona', 38000, 'Habitación doble'),
    ],
  },
  {
    title: 'Cancún y Playa del Carmen (23 mar)',
    includes: [
      'Vuelos redondos Durango-Cancún-Durango.',
      'Equipaje documentado de 25 kg, maleta de mano de hasta 10 kg y un artículo personal.',
      'Traslados aeropuerto-hotel-aeropuerto.',
      'Hospedaje 6 noches.',
      'Coordinador desde Durango y guías locales.',
      '4 comidas tipo buffet, 1 desayuno y comida a la carta.',
      '5 tours con traslados, entradas e impuestos: Chichén Itzá, pueblo mágico de Valladolid, 2 cenotes, Tulum, Cobá, Isla Mujeres en lancha o catamarán, Xcaret Plus y laguna de siete colores.',
    ].join('\n'),
    description: [
      'Semana Santa, del 23 al 29 de marzo. Playa del Carmen y Cancún.',
      'Se puede quitar o cambiar actividades.',
      'Itinerario:',
      '23 de marzo. Vuelo Durango-Cancún y transporte privado al hotel en Playa del Carmen. Noche libre.',
      '24 de marzo. Xcaret: ríos subterráneos, caleta, mariposario, acuario, aviario, México Espectacular y voladores de Papantla. Comida buffet.',
      '25 de marzo. Tulum, Cobá, un cenote y comida regional. Guía durante el recorrido.',
      '26 de marzo. Chichén Itzá, cenote, comida buffet y Valladolid.',
      '27 de marzo. Cambio de hotel a Cancún, Isla Mujeres en lancha (snorkel, museo subacuático, barco hundido) y comida buffet.',
      '28 de marzo. Laguna de Bacalar: paseo en lancha, alimentos y un cenote.',
      '29 de marzo. Traslado al aeropuerto de Cancún y vuelo a Durango.',
      'Los hoteles previstos no traen nombre en la ficha original.',
      roomNote,
    ].join('\n'),
    requirements: [
      'Precios por persona y por tipo de habitación.',
      'Menores de 0 y 1 año viajan gratis, sin asiento.',
      'Menores de 2 a 4 años: $18,500. Menores de 5 a 11 años: $19,900. Desde los 12 años, tarifa completa.',
      'Para la tarifa de menores deben ingresar mínimo 2 adultos. Máximo 4 personas por habitación.',
      'Aparta con $6,000 por persona. Abonos: 30 de diciembre, 30 de enero y 28 de febrero (liquidación).',
      'Anticipos y abonos no reembolsables.',
      office,
    ].join('\n'),
    children: roomsOnly('Cancún y Playa del Carmen (23 mar)', null, 'Tarifa por persona', [20900, 21500, 22500, 25500]),
  },
  {
    title: 'Guelaguetza (16 jul)',
    includes: [
      'Vuelos redondos Durango-Oaxaca-Durango.',
      'Equipaje documentado de 25 kg, maleta de mano de hasta 10 kg y un artículo personal.',
      'Traslados aeropuerto-hotel-aeropuerto.',
      'Hospedaje 8 días y 7 noches.',
      'Coordinador desde Durango y guías locales.',
      'Tours con traslados, entradas e impuestos: Hierve el Agua, Monte Albán, Mitla, San Martín Tilcajete, 7 bahías de Huatulco, taller de lana, barro negro en San Bartolo Coyotepec, árbol del Tule, fábrica de mezcal, laguna de Manialtepec, Mazunte, Puerto Ángel y Zipolite.',
    ].join('\n'),
    description: [
      'Del 16 al 23 de julio. Guelaguetza en Oaxaca, más Puerto Escondido y Huatulco.',
      'Hoteles previstos: Posada Don Mario y Bacanda.',
      'Itinerario:',
      '16 de julio. Vuelo a Oaxaca de Juárez y transporte al hotel. Tarde libre.',
      '17 de julio. Hierve el Agua, árbol del Tule, fábrica de mezcal, tapetes de lana y Mitla.',
      '18 de julio. Monte Albán, barro negro en San Bartolo Coyotepec y alebrijes en San Martín Tilcajete.',
      '19 de julio. Día libre: lunes del Cerro.',
      '20 de julio. Puerto Escondido y, a las 7:00 pm, lancha en la laguna de Manialtepec para ver la bioluminiscencia.',
      '21 de julio. Huatulco: lancha o catamarán por las 7 bahías y tiempo en una isla.',
      '22 de julio. Mazunte, lancha, Puerto Ángel y Zipolite.',
      '23 de julio. Traslado al aeropuerto y regreso.',
      roomNote,
    ].join('\n'),
    requirements: [
      'Precios por persona y por tipo de habitación.',
      'Menores de 0 y 1 año viajan gratis, sin asiento. Menores de 2 a 10 años: $18,000.',
      'Para la tarifa de menores deben ingresar mínimo 2 adultos. Máximo 4 personas por habitación.',
      'Aparta con $5,000 por persona. Abonos: 15 de enero, 15 de febrero, 15 de marzo, 15 de abril, 15 de mayo y 15 de junio (liquidación).',
      'Anticipos y abonos no reembolsables.',
      office,
    ].join('\n'),
    children: roomsOnly('Guelaguetza (16 jul)', null, 'Tarifa por persona', [19900, 20200, 20500, 23400]),
  },
  {
    title: 'Europa (28 jul)',
    includes: [
      'Vuelos redondos Durango-México-Londres-Madrid-México-Durango.',
      'Hospedaje 17 noches en hotel y 1 o 2 noches en Ciudad de México.',
      'Desayunos de acuerdo al itinerario.',
      'Guía de habla hispana y coordinador de grupo desde Durango.',
      'Traslados aeropuerto-hotel-aeropuerto y a las ciudades a visitar.',
      'Maleta documentada de hasta 23 kg, maleta de mano de hasta 10 kg y un artículo personal.',
      'Recorrido por Inglaterra, Suiza, Alemania, España, Austria, Francia, Italia, Luxemburgo y Liechtenstein.',
    ].join('\n'),
    description: [
      'Salida del 28 de julio al 17 de agosto.',
      'Lugares limitados. Hay más fechas de este destino; consúltalas.',
      'Si viajas solo, el costo adicional de la habitación individual se consulta: no tiene precio publicado.',
      'Opcionales con costo adicional, sin precio en esta ficha: London full day (Castillo de Windsor y London on Instagram), Versalles y crucero por el Sena, Castillo de Heidelberg, Monte Titlis, góndolas con serenata, full day Roma (Vaticano y Roma barroca), Mónaco walking tour, cena de despedida con flamenco, luces de París con barrio latino, Luxemburgo walking tour, Innsbruck walking tour, Nápoles y Pompeya, Toledo y día de compras en Madrid, y Brujas.',
    ].join('\n'),
    requirements: [
      'Aparta con $10,000. El resto: 15 de diciembre, 15 de enero, 15 de febrero, 15 de marzo, 15 de abril, 15 de mayo y 15 de junio (liquidación).',
      'Call center 6183150172.',
      office,
    ].join('\n'),
    children: [
      row('Europa (28 jul)', ['Saliendo de Durango'], 'Tarifa por persona saliendo de Durango', 74000, 'Saliendo de Durango'),
      row('Europa (28 jul)', ['Saliendo de Ciudad de México'], 'Tarifa por persona saliendo de Ciudad de México', 64500, 'Saliendo de Ciudad de México'),
    ],
  },
  {
    title: 'Costa Rica (26 ene)',
    includes: [
      'Vuelos redondos Durango-San José-Durango.',
      'Equipaje de mano y una maleta documentada de hasta 23 kg.',
      'Traslados aeropuerto-hotel-aeropuerto.',
      'Hospedaje 5 noches en hotel céntrico.',
      '4 desayunos continentales.',
      'Coordinador desde Durango y guías locales.',
      'Tour gastronómico y centro de San José, city tour en Alajuela, y recorrido de fauna (aves y perezosos).',
    ].join('\n'),
    description: [
      'Del 26 al 31 de enero. Grupo reducido, lugares limitados.',
      'El orden del itinerario puede cambiar. Los servicios incluidos se respetan.',
      'Itinerario:',
      '26 de enero. Salida de Durango a San José, con escala en Ciudad de México. Tarde en el hotel y noche libre.',
      '27 de enero. Tour gastronómico en el Mercado de Borbón y el Mercado Central (tamales y frutas). Teatro Nacional, Catedral Metropolitana y ciudad de los mangos: Museo Juan Santamaría, Teatro Alajuela, Mercado Municipal, Centro Cultural y Catedral. Tarde libre.',
      '28 de enero. Fauna en bosques urbanos, con telescopio. Tarde libre.',
      '28 al 30 de enero. Días libres. El coordinador apoya la reserva de tours opcionales.',
      '31 de enero. Vuelo con destino final Durango.',
      'Tours opcionales, no son el viaje: volcán Turrialba e Irazú $1,900 (sin comida); rafting en el río Pacuare $2,282 (11 a 12 horas, con comidas y equipo); isla Tortuga $2,800 (alrededor de 15 horas, comidas y bebidas); volcán Poás $2,332 (unas 8 horas, con desayuno, entrada y guía).',
      'Se sugieren de $7,000 a $10,000 por persona para alimentación y tours adicionales.',
      'Pasaporte vigente con al menos 6 meses al iniciar el viaje.',
      roomNote,
    ].join('\n'),
    requirements: [
      'Menores de 0 y 1 año viajan gratis, sin asiento. A partir de 2 años se paga completo.',
      'Aparta con $5,000 por persona. Abonos: 1 de diciembre y 2 de enero (liquidación).',
      'Anticipos y abonos no reembolsables por ningún motivo.',
      office,
    ].join('\n'),
    children: roomsOnly('Costa Rica (26 ene)', null, 'Tarifa por persona', [18800, 19100, 19550, 22300]),
  },
  {
    title: 'Tecate Pal Norte (25 mar)',
    includes: 'Paquetes Premium, Comfort, Gold, Smart, Ticket y Ride para Tecate Pal Norte. El precio de cada uno está en sus subproductos.',
    description: [
      'Festival de 3 días en su XV aniversario. Precios por persona.',
      'Sede: Parque Fundidora, Monterrey.',
      'Precios de preventa hasta el 15 de noviembre. Desde el 16 de noviembre suben $500 por persona en todos los paquetes.',
      'Hospedaje en Comfort Inn Valle, Quality Inn MTY La Fe o un hotel similar de la misma categoría o mejor.',
      'El acceso general puede ser boleto físico o digital.',
      'Itinerario:',
      'Salida de Paseo Durango el jueves 25 de marzo a las 11:59 pm.',
      'Llegada a Monterrey el viernes 26 de marzo alrededor de las 8:00 am, directo al hotel, y por la tarde traslado al festival.',
      'Los horarios de ida y vuelta del 26, 27 y 28 de marzo están por confirmar.',
      'Regreso al finalizar el festival, el lunes 29 de marzo entre 1:00 y 2:00 am. Llegada a Durango entre 9:00 y 10:00 am.',
      roomNote,
    ].join('\n'),
    requirements: [
      'Anticipo $1,000. Abonos: 30 de noviembre, 15 de diciembre, 30 de diciembre, 15 de enero, 30 de enero, 15 de febrero, 28 de febrero y 15 de marzo.',
      'Confirmada la reservación, no hay reembolso por cancelación del cliente. Si alguien del grupo cancela, ese dinero no se abona a otra persona.',
      'Si no se cumplen los pagos, el viaje queda cancelado.',
      office,
    ].join('\n'),
    children: [
      ...roomsOnly(
        'Tecate Pal Norte (25 mar)',
        'PREMIUM',
        'Transporte en autobús, hotel 2 noches, 2 desayunos, boleto general 3 días y traslados de ida y vuelta al concierto',
        [11300, 11900, 13100, 17100]
      ),
      ...roomsOnly(
        'Tecate Pal Norte (25 mar)',
        'COMFORT',
        'Hospedaje y boleto, sin transporte ni traslados',
        [10000, 10600, 11800, 15800]
      ),
      one('Tecate Pal Norte (25 mar)', 'GOLD', 'Transporte, traslados y boleto, sin hospedaje', 9800),
      ...roomsOnly(
        'Tecate Pal Norte (25 mar)',
        'SMART',
        'Transporte, traslados y hospedaje, sin boleto',
        [6100, 6700, 6900, 11900]
      ),
      row('Tecate Pal Norte (25 mar)', ['TICKET', 'General 3 días'], 'Boleto general 3 días', 7500, 'General 3 días'),
      row('Tecate Pal Norte (25 mar)', ['TICKET', 'Viernes'], 'Boleto general de un día', 2800, 'Viernes'),
      row('Tecate Pal Norte (25 mar)', ['TICKET', 'Sábado'], 'Boleto general de un día', 2800, 'Sábado'),
      row('Tecate Pal Norte (25 mar)', ['TICKET', 'Domingo'], 'Boleto general de un día', 2800, 'Domingo'),
      one(
        'Tecate Pal Norte (25 mar)',
        'RIDE',
        'Transporte y traslados desde el hotel del grupo, sin hospedaje ni boleto',
        2600
      ),
    ],
  },
];

const expected = {
  'Backstreet Boys (CDMX, 16 abr)': 41,
  'Backstreet Boys (CDMX, 19 abr)': 41,
  'Luis Miguel (Monterrey)': 50,
  'Disneyland California (31 mar)': 4,
  'Disneyland California (17 jul)': 4,
  'Colombia (22 mar)': 3,
  'Cancún y Playa del Carmen (23 mar)': 4,
  'Guelaguetza (16 jul)': 4,
  'Europa (28 jul)': 2,
  'Costa Rica (26 ene)': 4,
  'Tecate Pal Norte (25 mar)': 18,
};

function checkCatalog() {
  if (trips.length !== Object.keys(expected).length) {
    throw new Error(`Se esperaban ${Object.keys(expected).length} padres y hay ${trips.length}`);
  }
  const titles = new Set();
  for (const trip of trips) {
    if (expected[trip.title] !== trip.children.length) {
      throw new Error(`${trip.title}: se esperaban ${expected[trip.title]} hijos y hay ${trip.children.length}`);
    }
    const prices = trip.children.map((child) => child.price);
    trip.price = Math.min(...prices);
    for (const item of [trip, ...trip.children]) {
      if (titles.has(item.title)) throw new Error(`Título repetido: ${item.title}`);
      titles.add(item.title);
    }
  }
}

async function main() {
  checkCatalog();
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  const [companies] = await connection.query(
    'SELECT DISTINCT company_id FROM products WHERE parent_product_id IS NULL'
  );
  if (companies.length !== 1) {
    throw new Error(`Se esperaba una empresa con productos padre y hay ${companies.length}. No se insertó nada.`);
  }
  const companyId = companies[0].company_id;

  let parentsCreated = 0;
  let parentsSkipped = 0;
  let childrenCreated = 0;
  let childrenSkipped = 0;

  for (const trip of trips) {
    const [found] = await connection.query(
      'SELECT id, parent_product_id FROM products WHERE company_id = ? AND title = ? LIMIT 1',
      [companyId, trip.title]
    );
    let parentId;
    if (found.length) {
      if (found[0].parent_product_id) throw new Error(`El título del padre ya es un subproducto: ${trip.title}`);
      parentId = found[0].id;
      parentsSkipped += 1;
    } else {
      parentId = crypto.randomUUID();
      await connection.query(
        `INSERT INTO products
          (id, company_id, parent_product_id, title, description, requirements, includes, price, active, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, 1, NOW(), NOW())`,
        [parentId, companyId, trip.title, trip.description, trip.requirements, trip.includes, trip.price]
      );
      parentsCreated += 1;
    }

    for (const child of trip.children) {
      const [existing] = await connection.query(
        'SELECT id, parent_product_id FROM products WHERE company_id = ? AND title = ? LIMIT 1',
        [companyId, child.title]
      );
      if (existing.length) {
        if (String(existing[0].parent_product_id) !== String(parentId)) {
          throw new Error(`Título ya usado por otro producto: ${child.title}`);
        }
        childrenSkipped += 1;
        continue;
      }
      await connection.query(
        `INSERT INTO products
          (id, company_id, parent_product_id, title, description, requirements, includes, price, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 1, NOW(), NOW())`,
        [crypto.randomUUID(), companyId, parentId, child.title, child.description, child.includes, child.price]
      );
      childrenCreated += 1;
    }
  }

  console.log(
    `Padres creados: ${parentsCreated}. Padres ya existían: ${parentsSkipped}. Hijos creados: ${childrenCreated}. Hijos ya existían: ${childrenSkipped}.`
  );
  await connection.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

require('dotenv').config();
const crypto = require('crypto');
const mysql = require('mysql2/promise');

const rooms = [
  'Habitación cuádruple',
  'Habitación triple',
  'Habitación doble',
  'Habitación individual',
];

const zones = [
  'Cancha general',
  'Oriente o poniente baja',
  'Club seat oriente o poniente',
  'VIP A o B',
  'Pit izquierdo o derecho',
];

function withRooms(parent, tier, includes, pricesByZone) {
  return zones.flatMap((zone, zoneIndex) =>
    rooms.map((room, roomIndex) => ({
      title: `${parent} - ${tier} - ${zone} - ${room}`,
      includes,
      description: `${zone}, ${room}`,
      price: pricesByZone[zoneIndex][roomIndex],
    }))
  );
}

function zonesOnly(parent, tier, includes, prices) {
  return zones.map((zone, index) => ({
    title: `${parent} - ${tier} - ${zone}`,
    includes,
    description: zone,
    price: prices[index],
  }));
}

function roomsOnly(parent, tier, includes, prices) {
  return rooms.map((room, index) => ({
    title: `${parent} - ${tier} - ${room}`,
    includes,
    description: room,
    price: prices[index],
  }));
}

const premium = [
  [9000, 9300, 9600, 10000],
  [11000, 11300, 11600, 12000],
  [12000, 12300, 12600, 13000],
  [13000, 13300, 13600, 14000],
  [22500, 22800, 23100, 23500],
];

const comfort = [
  [8000, 8300, 8600, 9000],
  [10000, 10300, 10600, 11000],
  [11000, 11300, 11600, 12000],
  [12000, 12300, 12600, 13000],
  [21500, 21800, 22100, 22500],
];

const gold = [8000, 10000, 11000, 12000, 21500];
const only = [5000, 6650, 7600, 8950, 18500];

function catalog(parent, smartPrices) {
  return [
    ...withRooms(parent, 'PREMIUM', 'TRANSPORTE, TRASLADOS AL CONCIERTO, BOLETO Y HOSPEDAJE 2 NOCHES', premium),
    ...withRooms(parent, 'COMFORT', 'BOLETO Y HOSPEDAJE 2 NOCHES', comfort),
    ...zonesOnly(parent, 'GOLD', 'TRANSPORTE TRASLADOS Y BOLETO', gold),
    ...roomsOnly(parent, 'SMART', 'TRANSPORTE, TRASLADOS Y HOSPEDAJE', smartPrices),
    {
      title: `${parent} - RIDE`,
      includes: 'TRANSPORTE CON TRASLADOS AL CONCIERTO',
      description: null,
      price: 2500,
    },
    ...zonesOnly(parent, 'ONLY', 'SOLO BOLETO PARA EL EVENTO', only),
  ];
}

const catalogs = {
  'Karol G (Monterrey)': catalog('Karol G (Monterrey)', [3500, 3600, 3700, 4100]),
  'Stray city': catalog('Stray city', [4100, 4200, 4300, 4700]),
};

async function main() {
  const connection = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  let created = 0;
  let skipped = 0;

  for (const [parentTitle, children] of Object.entries(catalogs)) {
    const [parents] = await connection.query(
      'SELECT id, company_id FROM products WHERE title = ? AND parent_product_id IS NULL',
      [parentTitle]
    );
    if (!parents.length) {
      console.log(`Sin padre: ${parentTitle}`);
      continue;
    }
    const parent = parents[0];
    for (const child of children) {
      const [existing] = await connection.query(
        'SELECT id FROM products WHERE parent_product_id = ? AND title = ? LIMIT 1',
        [parent.id, child.title]
      );
      if (existing.length) {
        skipped += 1;
        continue;
      }
      await connection.query(
        `INSERT INTO products
          (id, company_id, parent_product_id, title, description, requirements, includes, price, active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?, ?, 1, NOW(), NOW())`,
        [crypto.randomUUID(), parent.company_id, parent.id, child.title, child.description, child.includes, child.price]
      );
      created += 1;
    }
  }

  console.log(`Creados: ${created}. Ya existían: ${skipped}.`);
  await connection.end();
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});

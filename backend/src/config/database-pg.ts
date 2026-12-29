import { Sequelize } from 'sequelize';
import { config } from './env';

const sequelizePg = new Sequelize(
  config.pg.name,
  config.pg.user,
  config.pg.password,
  {
    host: config.pg.host,
    port: config.pg.port,
    dialect: 'postgres',
    logging: false,
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
  }
);

/** n8n de TravelUp guarda `steps` en la base `aser-tours`, no en `PG_NAME`. */
export const sequelizeN8nPg =
  config.pg.name === 'aser-tours'
    ? sequelizePg
    : new Sequelize('aser-tours', config.pg.user, config.pg.password, {
        host: config.pg.host,
        port: config.pg.port,
        dialect: 'postgres',
        logging: false,
        pool: { max: 2, min: 0, acquire: 30000, idle: 10000 },
      });

export default sequelizePg;

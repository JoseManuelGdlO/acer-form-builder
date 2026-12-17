'use strict';

const DEFAULT_UNAVAILABLE_MESSAGE =
  'Por ahora el asistente no está disponible. Un asesor te atenderá en cuanto pueda.';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('bot_behavior', 'unavailable_message', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_UNAVAILABLE_MESSAGE,
    });
    await queryInterface.sequelize.query(
      'UPDATE bot_behavior SET unavailable_message = :message WHERE unavailable_message IS NULL OR unavailable_message = \'\'',
      { replacements: { message: DEFAULT_UNAVAILABLE_MESSAGE } }
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('bot_behavior', 'unavailable_message');
  },
};

'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('bot_behavior', 'mode', {
      type: Sequelize.STRING(16),
      allowNull: false,
      defaultValue: 'active',
    });
    await queryInterface.addColumn('bot_behavior', 'test_phones', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.sequelize.query(
      "UPDATE bot_behavior SET mode = 'inactive' WHERE is_active = 0"
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('bot_behavior', 'test_phones');
    await queryInterface.removeColumn('bot_behavior', 'mode');
  },
};

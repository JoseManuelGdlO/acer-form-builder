'use strict';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('products', 'parent_product_id', {
      type: Sequelize.UUID,
      allowNull: true,
      references: {
        model: 'products',
        key: 'id',
      },
      onDelete: 'CASCADE',
      onUpdate: 'CASCADE',
    });

    await queryInterface.addIndex('products', ['parent_product_id']);
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('products', ['parent_product_id']);
    await queryInterface.removeColumn('products', 'parent_product_id');
  },
};

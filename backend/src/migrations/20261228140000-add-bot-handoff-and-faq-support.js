'use strict';

const DEFAULT_ADVISOR_PHRASES = [
  'hablar con un asesor',
  'quiero un asesor',
  'pásame con una persona',
  'quiero hablar con alguien',
  'atención humana',
  'asesor',
].join('\n');

const DEFAULT_INTENT_QUESTION =
  '¿Quieres información para comprar un viaje, o necesitas soporte con un viaje que ya tienes? Soporte es, por ejemplo, boletos, pases de abordar, horarios o ubicación del camión.';

const DEFAULT_HANDOFF_MESSAGE =
  'A partir de aquí te escribe una persona. Esto ya no es el asistente automático.';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('bot_behavior', 'advisor_phrases', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_ADVISOR_PHRASES,
    });
    await queryInterface.addColumn('bot_behavior', 'intent_question', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_INTENT_QUESTION,
    });
    await queryInterface.addColumn('bot_behavior', 'handoff_message', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_HANDOFF_MESSAGE,
    });
    await queryInterface.addColumn('faqs', 'is_support', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('faqs', 'is_support');
    await queryInterface.removeColumn('bot_behavior', 'handoff_message');
    await queryInterface.removeColumn('bot_behavior', 'intent_question');
    await queryInterface.removeColumn('bot_behavior', 'advisor_phrases');
  },
};

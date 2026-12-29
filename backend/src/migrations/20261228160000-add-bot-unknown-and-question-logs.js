'use strict';

const DEFAULT_SUPPORT_PHRASES = [
  'cuanto me falta por pagar',
  'me falta por pagar',
  'ya aparté',
  'ya reserve',
  'mi viaje',
  'pase de abordar',
  'donde esta el camion',
].join('\n');

// Respuesta cuando el bot no reconoce la pregunta; ofrece asesor y el chat sigue abierto.
const DEFAULT_UNKNOWN_MESSAGE =
  'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?';

// Se concatena al mensaje anterior para recordar viajes, reserva o pedir asesor.
const DEFAULT_HELP_HINT =
  'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.';

module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('bot_behavior', 'support_phrases', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_SUPPORT_PHRASES,
    });
    await queryInterface.addColumn('bot_behavior', 'unknown_message', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_UNKNOWN_MESSAGE,
    });
    await queryInterface.addColumn('bot_behavior', 'help_hint', {
      type: Sequelize.TEXT,
      allowNull: false,
      defaultValue: DEFAULT_HELP_HINT,
    });
    await queryInterface.createTable('bot_question_logs', {
      id: {
        type: Sequelize.UUID,
        defaultValue: Sequelize.UUIDV4,
        primaryKey: true,
      },
      company_id: {
        type: Sequelize.UUID,
        allowNull: false,
        references: { model: 'companies', key: 'id' },
        onDelete: 'CASCADE',
      },
      phone: {
        type: Sequelize.STRING(50),
        allowNull: false,
      },
      mensaje: {
        type: Sequelize.TEXT,
        allowNull: false,
      },
      folded: {
        type: Sequelize.STRING(500),
        allowNull: false,
      },
      outcome: {
        type: Sequelize.STRING(16),
        allowNull: false,
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
      },
    });
    await queryInterface.addIndex('bot_question_logs', ['company_id', 'folded']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('bot_question_logs');
    await queryInterface.removeColumn('bot_behavior', 'help_hint');
    await queryInterface.removeColumn('bot_behavior', 'unknown_message');
    await queryInterface.removeColumn('bot_behavior', 'support_phrases');
  },
};

import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '../config/database';

interface BotBehaviorAttributes {
  id: string;
  companyId: string;
  name: string;
  greeting: string;
  personality: string;
  tone: 'formal' | 'friendly' | 'professional';
  fallbackMessage: string;
  responseDelay: number;
  isActive: boolean;
  mode: 'active' | 'inactive' | 'test';
  testPhones: string | null;
  unavailableMessage: string;
  sendUnavailableMessage: boolean;
  branchesText: string | null;
  socialLinks: string | null;
  contactPhone: string | null;
  advisorPhrases: string;
  intentQuestion: string;
  handoffMessage: string;
  supportPhrases: string;
  unknownMessage: string;
  helpHint: string;
  createdAt?: Date;
  updatedAt?: Date;
}

interface BotBehaviorCreationAttributes
  extends Optional<
    BotBehaviorAttributes,
    | 'id'
    | 'createdAt'
    | 'updatedAt'
    | 'branchesText'
    | 'socialLinks'
    | 'contactPhone'
    | 'mode'
    | 'testPhones'
    | 'unavailableMessage'
    | 'sendUnavailableMessage'
    | 'advisorPhrases'
    | 'intentQuestion'
    | 'handoffMessage'
    | 'supportPhrases'
    | 'unknownMessage'
    | 'helpHint'
  > {}

export class BotBehavior extends Model<BotBehaviorAttributes, BotBehaviorCreationAttributes> implements BotBehaviorAttributes {
  public id!: string;
  public companyId!: string;
  public name!: string;
  public greeting!: string;
  public personality!: string;
  public tone!: 'formal' | 'friendly' | 'professional';
  public fallbackMessage!: string;
  public responseDelay!: number;
  public isActive!: boolean;
  public mode!: 'active' | 'inactive' | 'test';
  public testPhones!: string | null;
  public unavailableMessage!: string;
  public sendUnavailableMessage!: boolean;
  public branchesText!: string | null;
  public socialLinks!: string | null;
  public contactPhone!: string | null;
  public advisorPhrases!: string;
  public intentQuestion!: string;
  public handoffMessage!: string;
  public supportPhrases!: string;
  public unknownMessage!: string;
  public helpHint!: string;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

BotBehavior.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    companyId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: {
        model: 'companies',
        key: 'id',
      },
      onDelete: 'CASCADE',
    },
    name: {
      type: DataTypes.STRING(255),
      allowNull: false,
      defaultValue: 'Asistente Saru',
    },
    greeting: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    personality: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    tone: {
      type: DataTypes.ENUM('formal', 'friendly', 'professional'),
      defaultValue: 'professional',
      allowNull: false,
    },
    fallbackMessage: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    responseDelay: {
      type: DataTypes.INTEGER,
      defaultValue: 500,
      allowNull: false,
    },
    isActive: {
      type: DataTypes.BOOLEAN,
      defaultValue: true,
      allowNull: false,
    },
    mode: {
      type: DataTypes.STRING(16),
      defaultValue: 'active',
      allowNull: false,
    },
    testPhones: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    unavailableMessage: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: 'Por ahora el asistente no está disponible. Un asesor te atenderá en cuanto pueda.',
    },
    sendUnavailableMessage: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    },
    branchesText: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    socialLinks: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    contactPhone: {
      type: DataTypes.STRING(64),
      allowNull: true,
    },
    advisorPhrases: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue:
        'hablar con un asesor\nquiero un asesor\npásame con una persona\nquiero hablar con alguien\natención humana\nasesor',
    },
    intentQuestion: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue:
        '¿Quieres información para comprar un viaje, o necesitas soporte con un viaje que ya tienes? Soporte es, por ejemplo, boletos, pases de abordar, horarios o ubicación del camión.',
    },
    handoffMessage: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: 'A partir de aquí te escribe una persona. Esto ya no es el asistente automático.',
    },
    supportPhrases: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue:
        'cuanto me falta por pagar\nme falta por pagar\nya aparté\nya reserve\nmi viaje\npase de abordar\ndonde esta el camion',
    },
    unknownMessage: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue: 'No reconozco esa pregunta. ¿Te gustaría hablar con un asesor?',
    },
    helpHint: {
      type: DataTypes.TEXT,
      allowNull: false,
      defaultValue:
        'Puedes preguntarme qué viajes hay disponibles, cómo reservar, o pedir hablar con un asesor.',
    },
  },
  {
    sequelize,
    tableName: 'bot_behavior',
    timestamps: true,
    underscored: true,
  }
);

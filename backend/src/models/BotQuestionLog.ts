import { DataTypes, Model, Optional } from 'sequelize';
import sequelize from '../config/database';

export type BotQuestionOutcome = 'unknown' | 'handoff';

interface BotQuestionLogAttributes {
  id: string;
  companyId: string;
  phone: string;
  mensaje: string;
  folded: string;
  outcome: BotQuestionOutcome;
  createdAt?: Date;
  updatedAt?: Date;
}

interface BotQuestionLogCreationAttributes
  extends Optional<BotQuestionLogAttributes, 'id' | 'createdAt' | 'updatedAt'> {}

export class BotQuestionLog
  extends Model<BotQuestionLogAttributes, BotQuestionLogCreationAttributes>
  implements BotQuestionLogAttributes
{
  public id!: string;
  public companyId!: string;
  public phone!: string;
  public mensaje!: string;
  public folded!: string;
  public outcome!: BotQuestionOutcome;
  public readonly createdAt!: Date;
  public readonly updatedAt!: Date;
}

BotQuestionLog.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    companyId: {
      type: DataTypes.UUID,
      allowNull: false,
      references: { model: 'companies', key: 'id' },
      onDelete: 'CASCADE',
      validate: { isUUID: 4 },
    },
    phone: {
      type: DataTypes.STRING(50),
      allowNull: false,
      validate: { notEmpty: true, len: [1, 50] },
    },
    mensaje: {
      type: DataTypes.TEXT,
      allowNull: false,
      validate: { notEmpty: true },
    },
    folded: {
      type: DataTypes.STRING(500),
      allowNull: false,
      validate: { notEmpty: true, len: [1, 500] },
    },
    outcome: {
      type: DataTypes.STRING(16),
      allowNull: false,
      validate: { isIn: [['unknown', 'handoff']] },
    },
  },
  {
    sequelize,
    tableName: 'bot_question_logs',
    timestamps: true,
    underscored: true,
  }
);

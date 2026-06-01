// app/models/Step.ts
import { Model, DataTypes, Optional } from 'sequelize';
import { sequelize } from './index';

export interface StepAttributes {
  id: string;
  recipeId: string;
  stepNumber: number;
  instruction: string;
  imageUrl: string | null;
  duration: number | null; // 該步驟定時器時間 (秒)
}

export interface StepCreationAttributes extends Optional<StepAttributes, 'id' | 'imageUrl' | 'duration'> {}

export class Step extends Model<StepAttributes, StepCreationAttributes> implements StepAttributes {
  public id!: string;
  public recipeId!: string;
  public stepNumber!: number;
  public instruction!: string;
  public imageUrl!: string | null;
  public duration!: number | null;
}

Step.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    recipeId: {
      type: DataTypes.UUID,
      allowNull: false,
      field: 'recipe_id',
    },
    stepNumber: {
      type: DataTypes.INTEGER,
      allowNull: false,
      field: 'step_number',
    },
    instruction: {
      type: DataTypes.TEXT,
      allowNull: false,
    },
    imageUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'image_url',
    },
    duration: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
  },
  {
    sequelize,
    tableName: 'steps',
    timestamps: false,
    indexes: [
      {
        unique: true,
        fields: ['recipe_id', 'step_number'],
      },
    ],
  }
);

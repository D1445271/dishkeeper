// app/models/MealPlan.ts
import { Model, DataTypes, Optional } from 'sequelize';
import { sequelize } from './index';

export interface MealPlanAttributes {
  id: string;
  userId: string;
  recipeId: string;
  planDate: Date;
  mealType: 'breakfast' | 'lunch' | 'dinner' | 'snack';
}

export interface MealPlanCreationAttributes extends Optional<MealPlanAttributes, 'id'> {}

export class MealPlan extends Model<MealPlanAttributes, MealPlanCreationAttributes> implements MealPlanAttributes {
  public id!: string;
  public userId!: string;
  public recipeId!: string;
  public planDate!: Date;
  public mealType!: 'breakfast' | 'lunch' | 'dinner' | 'snack';
}

MealPlan.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    userId: {
      type: DataTypes.UUID,
      allowNull: false,
      field: 'user_id',
    },
    recipeId: {
      type: DataTypes.UUID,
      allowNull: false,
      field: 'recipe_id',
    },
    planDate: {
      type: DataTypes.DATEONLY, // 只保留 YYYY-MM-DD
      allowNull: false,
      field: 'plan_date',
    },
    mealType: {
      type: DataTypes.STRING(20),
      allowNull: false,
      field: 'meal_type',
      validate: {
        isIn: [['breakfast', 'lunch', 'dinner', 'snack']],
      },
    },
  },
  {
    sequelize,
    tableName: 'meal_plans',
    timestamps: false,
    indexes: [
      {
        fields: ['user_id', 'plan_date'],
      },
    ],
  }
);

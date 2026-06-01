// app/models/Ingredient.ts
import { Model, DataTypes, Optional } from 'sequelize';
import { sequelize } from './index';

export interface IngredientAttributes {
  id: string;
  recipeId: string;
  name: string;
  amount: number;
  unit: string | null;
  category: string;
}

export interface IngredientCreationAttributes extends Optional<IngredientAttributes, 'id' | 'unit' | 'category'> {}

export class Ingredient extends Model<IngredientAttributes, IngredientCreationAttributes> implements IngredientAttributes {
  public id!: string;
  public recipeId!: string;
  public name!: string;
  public amount!: number;
  public unit!: string | null;
  public category!: string;
}

Ingredient.init(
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
    name: {
      type: DataTypes.STRING(100),
      allowNull: false,
    },
    amount: {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: false,
    },
    unit: {
      type: DataTypes.STRING(50),
      allowNull: true,
    },
    category: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: '其他',
    },
  },
  {
    sequelize,
    tableName: 'ingredients',
    timestamps: false,
  }
);

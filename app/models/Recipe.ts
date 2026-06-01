// app/models/Recipe.ts
import { Model, DataTypes, Optional } from 'sequelize';
import { sequelize } from './index';

export interface RecipeAttributes {
  id: string;
  userId: string;
  title: string;
  description: string | null;
  sourceUrl: string | null;
  imageUrl: string | null;
  servings: number;
  prepTime: number | null;
  cookTime: number | null;
  rating: number | null;
  notes: string | null;
  dirty: boolean;
  updatedAt: Date;
}

export interface RecipeCreationAttributes extends Optional<RecipeAttributes, 'id' | 'description' | 'sourceUrl' | 'imageUrl' | 'prepTime' | 'cookTime' | 'rating' | 'notes' | 'dirty' | 'updatedAt'> {}

export class Recipe extends Model<RecipeAttributes, RecipeCreationAttributes> implements RecipeAttributes {
  public id!: string;
  public userId!: string;
  public title!: string;
  public description!: string | null;
  public sourceUrl!: string | null;
  public imageUrl!: string | null;
  public servings!: number;
  public prepTime!: number | null;
  public cookTime!: number | null;
  public rating!: number | null;
  public notes!: string | null;
  public dirty!: boolean;
  public readonly updatedAt!: Date;
}

Recipe.init(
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
    title: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    sourceUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'source_url',
    },
    imageUrl: {
      type: DataTypes.TEXT,
      allowNull: true,
      field: 'image_url',
    },
    servings: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 2,
    },
    prepTime: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: 'prep_time',
    },
    cookTime: {
      type: DataTypes.INTEGER,
      allowNull: true,
      field: 'cook_time',
    },
    rating: {
      type: DataTypes.INTEGER,
      allowNull: true,
      validate: {
        min: 1,
        max: 5,
      },
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    dirty: {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    },
    updatedAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'updated_at',
    },
  },
  {
    sequelize,
    tableName: 'recipes',
    timestamps: true,
    updatedAt: 'updatedAt',
    createdAt: false, // 關閉自動產生的 createdAt
  }
);

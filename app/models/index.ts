// app/models/index.ts
import { Sequelize } from 'sequelize';

// 1. 初始化 Sequelize 連線實例
// 預設讀取環境變數 DATABASE_URL，若無則降級為本地記憶體 SQLite 用於單元測試/開發
const databaseUrl = process.env.DATABASE_URL || 'sqlite::memory:';

export const sequelize = new Sequelize(databaseUrl, {
  dialect: databaseUrl.startsWith('sqlite') ? 'sqlite' : 'postgres',
  logging: process.env.NODE_ENV === 'development' ? console.log : false,
  pool: {
    max: 5,
    min: 0,
    acquire: 30000,
    idle: 10000,
  },
});

// 2. 導入所有 Model 實作
import { User } from './User';
import { Recipe } from './Recipe';
import { Ingredient } from './Ingredient';
import { Step } from './Step';
import { MealPlan } from './MealPlan';
import { Tag } from './Tag';

// 3. 配置模型之間的關係 (Associations Setup)

// A. 使用者 (User) 與 食譜 (Recipe)
User.hasMany(Recipe, {
  foreignKey: 'userId',
  as: 'recipes',
  onDelete: 'CASCADE',
});
Recipe.belongsTo(User, {
  foreignKey: 'userId',
  as: 'user',
});

// B. 食譜 (Recipe) 與 食材 (Ingredient)
Recipe.hasMany(Ingredient, {
  foreignKey: 'recipeId',
  as: 'ingredients',
  onDelete: 'CASCADE',
});
Ingredient.belongsTo(Recipe, {
  foreignKey: 'recipeId',
  as: 'recipe',
});

// C. 食譜 (Recipe) 與 步驟 (Step)
Recipe.hasMany(Step, {
  foreignKey: 'recipeId',
  as: 'steps',
  onDelete: 'CASCADE',
});
Step.belongsTo(Recipe, {
  foreignKey: 'recipeId',
  as: 'recipe',
});

// D. 使用者 (User) 與 膳食計畫 (MealPlan)
User.hasMany(MealPlan, {
  foreignKey: 'userId',
  as: 'mealPlans',
  onDelete: 'CASCADE',
});
MealPlan.belongsTo(User, {
  foreignKey: 'userId',
  as: 'user',
});

// E. 食譜 (Recipe) 與 膳食計畫 (MealPlan)
Recipe.hasMany(MealPlan, {
  foreignKey: 'recipeId',
  as: 'mealPlans',
  onDelete: 'CASCADE',
});
MealPlan.belongsTo(Recipe, {
  foreignKey: 'recipeId',
  as: 'recipe',
});

// F. 食譜 (Recipe) 與 標籤 (Tag) [多對多關聯 - Many-to-Many]
Recipe.belongsToMany(Tag, {
  through: 'recipe_tags',
  foreignKey: 'recipeId',
  otherKey: 'tagId',
  timestamps: false,
  as: 'tags',
});
Tag.belongsToMany(Recipe, {
  through: 'recipe_tags',
  foreignKey: 'tagId',
  otherKey: 'recipeId',
  timestamps: false,
  as: 'recipes',
});

// 4. 匯出所有 Model 與連線實例
export {
  User,
  Recipe,
  Ingredient,
  Step,
  MealPlan,
  Tag
};

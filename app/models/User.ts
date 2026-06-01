// app/models/User.ts
import { Model, DataTypes, Optional } from 'sequelize';
import { sequelize } from './index';

// 1. 定義資料庫欄位屬性介面
export interface UserAttributes {
  id: string;
  email: string;
  passwordHash: string;
  displayName: string | null;
  createdAt: Date;
}

// 2. 定義建立 Model 時的可選欄位 (id 與 createdAt 由資料庫自動產生)
export interface UserCreationAttributes extends Optional<UserAttributes, 'id' | 'createdAt'> {}

// 3. 實作 Sequelize Model 類別並綁定型別
export class User extends Model<UserAttributes, UserCreationAttributes> implements UserAttributes {
  public id!: string;
  public email!: string;
  public passwordHash!: string;
  public displayName!: string | null;
  public readonly createdAt!: Date;
}

// 4. 初始化欄位配置
User.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    email: {
      type: DataTypes.STRING(255),
      allowNull: false,
      unique: true,
      validate: {
        isEmail: true,
      },
    },
    passwordHash: {
      type: DataTypes.STRING(255),
      allowNull: false,
      field: 'password_hash',
    },
    displayName: {
      type: DataTypes.STRING(100),
      allowNull: true,
      field: 'display_name',
    },
    createdAt: {
      type: DataTypes.DATE,
      allowNull: false,
      defaultValue: DataTypes.NOW,
      field: 'created_at',
    },
  },
  {
    sequelize,
    tableName: 'users',
    timestamps: false, // 關閉自動產生的 updatedAt，採用資料庫預設建立時間
  }
);

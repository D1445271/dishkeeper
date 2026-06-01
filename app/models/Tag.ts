// app/models/Tag.ts
import { Model, DataTypes, Optional } from 'sequelize';
import { sequelize } from './index';

export interface TagAttributes {
  id: string;
  name: string;
}

export interface TagCreationAttributes extends Optional<TagAttributes, 'id'> {}

export class Tag extends Model<TagAttributes, TagCreationAttributes> implements TagAttributes {
  public id!: string;
  public name!: string;
}

Tag.init(
  {
    id: {
      type: DataTypes.UUID,
      defaultValue: DataTypes.UUIDV4,
      primaryKey: true,
    },
    name: {
      type: DataTypes.STRING(50),
      allowNull: false,
      unique: true,
    },
  },
  {
    sequelize,
    tableName: 'tags',
    timestamps: false,
  }
);

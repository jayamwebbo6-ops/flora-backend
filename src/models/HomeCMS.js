const { DataTypes } = require("sequelize");
const sequelize = require("../config/db");

const HomeCMS = sequelize.define(
  "HomeCMS",
  {
    id: {
      type: DataTypes.INTEGER,
      primaryKey: true,
      autoIncrement: true,
    },
    homeSlider: {
      type: DataTypes.JSON,
      defaultValue: [],
      allowNull: false,
      comment: "Array of hero slide objects"
    },
    categoryGrid: {
      type: DataTypes.JSON,
      defaultValue: [],
      allowNull: false,
      comment: "Array of 4 category grid objects with category name, link, and image"
    },
    featuredProducts: {
      type: DataTypes.JSON,
      defaultValue: [],
      allowNull: false,
      comment: "Array of product IDs to be displayed on featured list"
    },
  },
  {
    tableName: "home_cms",
    timestamps: true,
  }
);

module.exports = HomeCMS;

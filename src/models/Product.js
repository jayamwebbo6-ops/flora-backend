const { DataTypes } = require("sequelize")
const sequelize = require("../config/db")

const Product = sequelize.define(
  "Product",
  {
    id: {
      type: DataTypes.BIGINT.UNSIGNED,
      primaryKey: true,
      autoIncrement: true,
    },
    name: {
      type: DataTypes.STRING,
      allowNull: false,
      validate: {
        notEmpty: true,
        len: [1, 255],
      },
    },
    description: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    stock: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
      validate: {
        min: 0,
      },
    },
    shortDescription: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    slug: {
      type: DataTypes.STRING,
      allowNull: false,
    },
    categoryId: {
      type: DataTypes.INTEGER,
      allowNull: false,
      references: {
        model: "categories",
        key: "id",
      },
    },
    brand: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    tags: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    images: {
      type: DataTypes.JSON,
      allowNull: true,
    },
    lowStockThreshold: {
      type: DataTypes.INTEGER,
      defaultValue: 10,
    },
    availability: {
      type: DataTypes.ENUM("in_stock", "out_of_stock", "pre_order", "discontinued"),
      defaultValue: "in_stock",
    },
    status: {
      type: DataTypes.ENUM("active", "inactive", "draft"),
      defaultValue: "active",
    },
    featured: {
      type: DataTypes.BOOLEAN,
      defaultValue: false,
    },
    rating: {
      type: DataTypes.DECIMAL(3, 2),
      defaultValue: 0,
      validate: {
        min: 0,
        max: 5,
      },
    },
    reviewCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    seoTitle: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    seoDescription: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    metaKeywords: {
      type: DataTypes.STRING,
      allowNull: true,
    },
    reservedStock: {
      type: DataTypes.JSON,
      defaultValue: {}
    },
    // ✅ FIXED SINGLE variants field with proper JSON parsing
    variants: {
      type: DataTypes.JSON,
      allowNull: false,
      validate: {
        isValidVariants(value) {
          // CRITICAL: Handle both string and object input
          let variants;
          try {
            variants = typeof value === 'string' ? JSON.parse(value) : value;
          } catch (e) {
            throw new Error('Variants must be valid JSON');
          }

          if (!Array.isArray(variants) || variants.length === 0) {
            throw new Error('Variants must be a non-empty array');
          }

          variants.forEach((variant, index) => {
            // Check if at least one of color, size, or weight is present
            const color = variant.color?.trim();
            const size = variant.size?.trim();
            const weight = variant.weight?.trim();
            
            const hasAttribute = (color && color !== "") || 
                               (size && size !== "") || 
                               (weight && weight !== "");

            if (!hasAttribute) {
              throw new Error(`Variant at index ${index} must have at least one attribute (Color, Size, or Weight)`);
            }

            // Price and Quantity are still required
            if (variant.price == null || isNaN(Number.parseFloat(variant.price))) {
              throw new Error(`Variant at index ${index} must have a valid price`);
            }
            if (
              variant.quantity === undefined ||
              variant.quantity === null ||
              isNaN(Number.parseInt(variant.quantity))
            ) {
              throw new Error(`Variant at index ${index} must have a valid quantity`);
            }
            // images are optional in variant now
            if (variant.images) {
              if (!Array.isArray(variant.images)) throw new Error(`Images for variant ${index} must be an array`);
              variant.images.forEach((img, imgIndex) => {
                if (typeof img !== 'string') {
                  throw new Error(`Image at index ${imgIndex} in variant ${index} must be a valid string`);
                }
              });
            }
          });
        },
      },
    },
    viewCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    salesCount: {
      type: DataTypes.INTEGER,
      defaultValue: 0,
    },
    lastStockUpdate: {
      type: DataTypes.DATE,
      allowNull: true,
    },
  },
  {
    tableName: "products",
    timestamps: true,
    indexes: [
      { fields: ["slug"] },
      { fields: ["categoryId"] },
      { fields: ["brand"] },
      { fields: ["status"] },
      { fields: ["featured"] },
      { fields: ["rating"] },
      { fields: ["availability"] },
    ],
  }
);

// module.exports remains
module.exports = Product;

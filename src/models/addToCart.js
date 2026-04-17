const { DataTypes } = require("sequelize");
const sequelize = require("../config/db");

const Cart = sequelize.define("Cart",
    {
        id: {
            type: DataTypes.BIGINT.UNSIGNED, // bigint(20) unsigned
            primaryKey: true,
            autoIncrement: true,
        },
        userId: {
            type: DataTypes.INTEGER, // int(11)
            allowNull: false,
        },
        productId: {
            type: DataTypes.BIGINT.UNSIGNED, // must match Product.id
            allowNull: false,
        },

        color: {
            type: DataTypes.STRING(50),
            allowNull: true,
        },
        size: {
            type: DataTypes.STRING(50),
            allowNull: true,
        },
        weight: {
            type: DataTypes.STRING(50),
            allowNull: true,
        },
        quantity: {
            type: DataTypes.INTEGER, // int(11)
            allowNull: false,
            defaultValue: 1,
        },
        price: {
            type: DataTypes.INTEGER, // int(11)
            allowNull: false,
        },
        originalPrice: {
            type: DataTypes.INTEGER, // int(11)
            allowNull: true,
        },
        image: {
            type: DataTypes.STRING(255), // varchar(255)
            allowNull: true,
        },
        addedAt: {
            type: DataTypes.DATE, // datetime
            field: "added_at",    // maps to DB column
            defaultValue: DataTypes.NOW, // current_timestamp()
        },
    },
    {
        tableName: "cart",
        timestamps: false, // because added_at already exists and no updated_at
    }
);

module.exports = Cart;

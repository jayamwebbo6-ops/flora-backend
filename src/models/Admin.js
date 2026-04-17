const { DataTypes } = require('sequelize');
const sequelize = require('../config/db');

const Admin = sequelize.define('Admin', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true
  },
  username: {
    type: DataTypes.STRING,
    allowNull: false
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false
  },
  email: {
    type: DataTypes.STRING
  },
  phone: {
    type: DataTypes.STRING
  },
  password: {
    type: DataTypes.STRING,
    allowNull: false
  },
  avatar: {
    type: DataTypes.STRING
  },
  role: {
    type: DataTypes.STRING,
    defaultValue: 'admin'
  },
  department: {
    type: DataTypes.STRING,
    defaultValue: 'Administration'
  },
  joinDate: {
    type: DataTypes.STRING,
    defaultValue: 'January 2024'
  },
  resetOTP: {
    type: DataTypes.STRING
  },
  resetOTPExpiry: {
    type: DataTypes.DATE
  }
}, {
  timestamps: true,
  tableName: 'admin'
});

module.exports = Admin;

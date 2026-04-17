const Product = require("./Product");
const Category = require("./Category");
const User = require("./User");
const Admin = require("./Admin");
const Color = require("./Color");
const Size = require("./Size");
const Weight = require("./Weight");
const Wishlist = require("./wishlist");
const Cart = require("./addToCart");
const Address = require("./Address");
const Order = require("./Order");
const OrderItem = require("./OrderItem");
const Review = require("./Review");
const StockReservation = require("./StockReservation");
const HomeCMS = require("./HomeCMS");

// Product and Category Relationship
Product.belongsTo(Category, { foreignKey: "categoryId", as: "category" });
Category.hasMany(Product, { as: "products", foreignKey: "categoryId" });

// Category Self-Relationship (Breadcrumbs and Subcategories)
Category.hasMany(Category, { as: "children", foreignKey: "parentId" });
Category.belongsTo(Category, { as: "parent", foreignKey: "parentId" });

// User and Wishlist Relationship
User.hasMany(Wishlist, { as: "wishlistItems", foreignKey: "userId" });
Wishlist.belongsTo(User, { as: "user", foreignKey: "userId" });

// Product and Wishlist Relationship
Product.hasMany(Wishlist, { as: "wishlistItems", foreignKey: "productId" });
Wishlist.belongsTo(Product, { as: "product", foreignKey: "productId" });

// User and Cart Relationship
User.hasMany(Cart, { as: "cartItems", foreignKey: "userId" });
Cart.belongsTo(User, { as: "user", foreignKey: "userId" });

// Product and Cart Relationship
Product.hasMany(Cart, { as: "cartItems", foreignKey: "productId" });
Cart.belongsTo(Product, { as: "product", foreignKey: "productId" });

// User and Address Relationship
User.hasMany(Address, { as: "addresses", foreignKey: "userId" });
Address.belongsTo(User, { as: "user", foreignKey: "userId" });

// User and Order Relationship
User.hasMany(Order, { as: "orders", foreignKey: "userId" });
Order.belongsTo(User, { as: "user", foreignKey: "userId" });

// Order and OrderItem Relationship
Order.hasMany(OrderItem, { as: "items", foreignKey: "orderId" });
OrderItem.belongsTo(Order, { as: "order", foreignKey: "orderId" });

// Product and OrderItem Relationship
Product.hasMany(OrderItem, { as: "orderItems", foreignKey: "productId" });
OrderItem.belongsTo(Product, { as: "product", foreignKey: "productId" });

// Review Relationships
Product.hasMany(Review, { as: "reviews", foreignKey: "productId" });
Review.belongsTo(Product, { as: "product", foreignKey: "productId" });

User.hasMany(Review, { as: "reviews", foreignKey: "userId" });
Review.belongsTo(User, { as: "user", foreignKey: "userId" });

Order.hasMany(Review, { as: "reviews", foreignKey: "orderId" });
Review.belongsTo(Order, { as: "order", foreignKey: "orderId" });

// StockReservation Relationships
User.hasMany(StockReservation, { as: "reservations", foreignKey: "userId" });
StockReservation.belongsTo(User, { as: "user", foreignKey: "userId" });

Product.hasMany(StockReservation, { as: "reservations", foreignKey: "productId" });
StockReservation.belongsTo(Product, { as: "product", foreignKey: "productId" });

module.exports = { Product, Category, User, Admin, Color, Size, Weight, Wishlist, Cart, Address, Order, OrderItem, Review, StockReservation, HomeCMS };

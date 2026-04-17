const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const cartController = require("../controller/addToCartController");

// ========================
// Cart Routes
// ========================
router.get("/", authMiddleware, cartController.getCart);
router.post("/", authMiddleware, cartController.addToCart);
router.delete("/clear", authMiddleware, cartController.clearCart);
router.put("/:id", authMiddleware, cartController.updateCartItem);
router.delete("/:id", authMiddleware, cartController.removeCartItem);

module.exports = router;

const express = require("express");
const router = express.Router();
const authMiddleware = require("../middleware/authMiddleware");
const wishlistController = require("../controller/wishlistController");

// ========================
// Wishlist Routes
// ========================
router.get("/", authMiddleware, wishlistController.getWishlist);
router.post("/", authMiddleware, wishlistController.addToWishlist);
router.delete("/:productId", authMiddleware, wishlistController.removeFromWishlist);

module.exports = router;

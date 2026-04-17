const Cart = require("../models/addToCart");
const Product = require("../models/Product");
const Color = require("../models/Color");

// Get cart items for a user
exports.getCart = async (req, res) => {
    try {
        const cartItems = await Cart.findAll({
            where: { userId: req.userId },

            include: [
                {
                    model: Product,
                    as: "product",
                    attributes: ["id", "name", "variants", "images", "slug"],
                    required: true,
                },
            ],
        });

        // Fetch colors to map hex codes
        const activeColors = await Color.findAll({ where: { isActive: true } });
        const colorMap = {};
        activeColors.forEach(c => {
            colorMap[c.name.trim().toLowerCase()] = c.color_code;
        });

        const itemsWithCodes = cartItems.map(item => {
            const i = item.toJSON();
            i.colorCode = colorMap[(i.color || "").trim().toLowerCase()] || i.color;

            // Recalculate price from product variants to ensure accuracy
            let variants = [];
            try {
                variants = typeof i.product?.variants === "string"
                    ? JSON.parse(i.product.variants)
                    : i.product?.variants || [];
            } catch (e) {
                variants = [];
            }

            // Find the matching variant by color, size, and weight
            const matchedVariant = variants.find(v =>
                v.color === i.color &&
                (!i.size || v.size === i.size) &&
                (!i.weight || v.weight === i.weight)
            ) || variants.find(v => v.color === i.color) || variants[0];

            if (matchedVariant) {
                // Recalculate the selling price from variant data
                const vPrice = Number(matchedVariant.price || 0);
                const vOriginal = Number(matchedVariant.originalPrice || 0);
                const correctPrice = (vPrice > 0 && vOriginal > 0) ? Math.min(vPrice, vOriginal) : (vPrice || vOriginal);
                
                // Update price if stored price is 0 or stale
                if (correctPrice > 0 && (i.price === 0 || i.price !== correctPrice)) {
                    i.price = correctPrice;
                }

                // Add stock info
                const stock = Number(matchedVariant.quantity || 0);
                i.inStock = stock > 0;
                i.availableStock = stock;
            } else {
                i.inStock = true; // Default to in-stock if no variant info
                i.availableStock = Infinity;
            }

            return i;
        });

        res.json({
            success: true,
            items: itemsWithCodes,
        });
    } catch (err) {
        console.log(err);
        res.status(500).json({ success: false, message: "Error fetching cart" });
    }
};

// Add item to cart
exports.addToCart = async (req, res) => {
    const { productId, color = 'N/A', size = null, weight = null, image } = req.body;
    const quantity = Number(req.body.quantity) || 1;
    const clientPrice = Number(req.body.price ?? 0);

    if (!productId) {
        return res.status(400).json({
            success: false,
            message: "productId is required",
        });
    }

    try {
        const product = await Product.findByPk(productId);
        if (!product) {
            return res.status(404).json({ success: false, message: "Product not found" });
        }

        // Parse variants safely
        let variants = [];
        try {
            variants = typeof product.variants === "string"
                ? JSON.parse(product.variants)
                : product.variants || [];
        } catch (error) {
            variants = [];
        }

        // Find the matching variant
        const variant = variants.find(v =>
            v.color === color &&
            (!size || v.size === size) &&
            (!weight || v.weight === weight)
        ) || variants.find(v => v.color === color) || variants[0];

        // Calculate correct price server-side
        let price = clientPrice;
        if (variant) {
            const vPrice = Number(variant.price || 0);
            const vOriginal = Number(variant.originalPrice || 0);
            const correctPrice = (vPrice > 0 && vOriginal > 0) ? Math.min(vPrice, vOriginal) : (vPrice || vOriginal);
            if (correctPrice > 0) {
                price = correctPrice;
            }
        }

        // Check stock availability
        const availableStock = variant ? Number(variant.quantity || 0) : Infinity;
        if (availableStock <= 0) {
            return res.status(400).json({
                success: false,
                message: "This product variant is currently out of stock."
            });
        }

        const [cartItem, created] = await Cart.findOrCreate({
            where: { userId: req.userId, productId, color, size, weight },
            defaults: {
                quantity: Math.min(Number(quantity), availableStock),
                price: Number(price),
                image: image || null,
            },
        });

        if (!created) {
            const newQuantity = Number(cartItem.quantity) + Number(quantity);
            if (availableStock !== Infinity && newQuantity > availableStock) {
                return res.status(400).json({
                    success: false,
                    message: `Only ${availableStock} units available. You already have ${cartItem.quantity} in cart.`
                });
            }
            cartItem.quantity = newQuantity;
            cartItem.price = Number(price);
            if (image) cartItem.image = image;
            await cartItem.save();
        }

        // Return with product info
        const fullItem = await Cart.findOne({
            where: { id: cartItem.id },
            include: [{
                model: Product,
                as: "product",
                attributes: ["id", "name", "variants", "images", "slug"],
            }],
        });

        res.status(201).json({
            success: true,
            message: created ? "Item added to cart" : "Item quantity updated",
            item: fullItem,
        });
    } catch (error) {
        console.error("Error adding to cart:", error);
        res.status(500).json({
            success: false,
            message: "Failed to add to cart",
            error: error.message,
        });
    }
};

// Clear item from cart
exports.clearCart = async (req, res) => {
    try {

        const userId = req.userId;
        const deletedCount = await Cart.destroy({
            where: { userId }
        });

        if (deletedCount === 0) {
            return res.status(404).json({
                success: false,
                message: "No items found in cart"
            });
        }

        res.json({
            success: true,
            message: "All cart items cleared"
        });
    } catch (error) {
        console.error("Error clearing cart:", error);
        res.status(500).json({
            success: false,
            message: "Failed to clear cart",
            error: error.message
        });
    }
};

// Update cart item quantity
exports.updateCartItem = async (req, res) => {
    const { quantity } = req.body;
    const cartId = req.params.id;

    if (!quantity) {
        return res.status(400).json({
            success: false,
            message: "Quantity is required",
        });
    }

    try {
        const cartItem = await Cart.findOne({
            where: { id: cartId, userId: req.userId },
            include: [{ model: Product, as: 'product' }]
        });

        if (!cartItem) {
            return res.status(404).json({ success: false, message: "Cart item not found" });
        }

        // Validate stock
        let variants = [];
        try {
            variants = typeof cartItem.product.variants === "string"
                ? JSON.parse(cartItem.product.variants)
                : cartItem.product.variants || [];
        } catch (error) {
            variants = cartItem.product.variants || [];
        }

        const variant = variants.find(v => v.color === cartItem.color && v.size === cartItem.size && v.weight === cartItem.weight)
            || variants.find(v => v.color === cartItem.color) || variants[0];
        if (variant) {
            const availableStock = Number(variant.quantity || 0);
            if (availableStock <= 0) {
                return res.status(400).json({
                    success: false,
                    message: "This item is currently out of stock."
                });
            }
            if (quantity > availableStock) {
                return res.status(400).json({
                    success: false,
                    message: `Only ${availableStock} units available in stock.`
                });
            }

            // Recalculate price if stale
            const vPrice = Number(variant.price || 0);
            const vOriginal = Number(variant.originalPrice || 0);
            const correctPrice = (vPrice > 0 && vOriginal > 0) ? Math.min(vPrice, vOriginal) : (vPrice || vOriginal);
            if (correctPrice > 0 && (cartItem.price === 0 || cartItem.price !== correctPrice)) {
                cartItem.price = correctPrice;
            }
        }

        cartItem.quantity = quantity;
        await cartItem.save();

        res.json({ success: true, message: "Cart updated", item: cartItem });
    } catch (error) {
        console.error("Error updating cart:", error);
        res.status(500).json({
            success: false,
            message: "Failed to update cart",
            error: error.message,
        });
    }
};

// Remove item from cart
exports.removeCartItem = async (req, res) => {
    const cartId = req.params.id;

    try {
        const cartItem = await Cart.findOne({ where: { id: cartId, userId: req.userId } });

        if (!cartItem) {
            return res.status(404).json({ success: false, message: "Cart item not found" });
        }

        await cartItem.destroy();

        res.json({ success: true, message: "Cart item removed" });
    } catch (error) {
        console.error("Error removing cart item:", error);
        res.status(500).json({
            success: false,
            message: "Failed to remove cart item",
            error: error.message,
        });
    }
};

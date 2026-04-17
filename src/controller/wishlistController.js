const Wishlist = require("../models/wishlist");
const Product = require("../models/Product");
const Color = require("../models/Color");

// GET user's wishlist
exports.getWishlist = async (req, res) => {
  try {
    const wishlistItems = await Wishlist.findAll({
      where: { userId: req.userId },
      include: [
        {
          model: Product,
          as: "product",
          attributes: ["id", "name", "variants", "images", "slug"],
          required: true,
        },
      ],
      order: [["createdAt", "DESC"]],
    });

    // Fetch colors to map hex codes (Robust Mapping)
    const activeColors = await Color.findAll({ where: { isActive: true } });
    const colorMap = {};
    activeColors.forEach(c => {
      colorMap[c.name.trim().toLowerCase()] = c.color_code;
    });

    const formattedItems = wishlistItems.map((item) => {
      let variants = [];
      let productImages = [];
      let wishlistImage = "https://via.placeholder.com/100";

      try {
        variants =
          typeof item.product.variants === "string"
            ? JSON.parse(item.product.variants)
            : item.product.variants || [];

        productImages =
          typeof item.product.images === "string"
            ? JSON.parse(item.product.images)
            : item.product.images || [];
      } catch (err) {
        console.error("Parse error:", err);
      }

      // Pick first variant image if available
      if (variants.length && Array.isArray(variants[0].images) && variants[0].images.length) {
        const img = variants[0].images[0];
        wishlistImage = img.startsWith("http") ? img : `${process.env.BACKEND_URL}/${img}`;
      }
      // fallback to product image
      else if (productImages.length) {
        const img = productImages[0];
        wishlistImage = img.startsWith("http") ? img : `${process.env.BACKEND_URL}/${img}`;
      }

      const selectedVariant = variants[0] || {};
      const colorName = selectedVariant.color || "";

      // Calculate correct selling price
      const vPrice = Number(selectedVariant.price || 0);
      const vOriginal = Number(selectedVariant.originalPrice || 0);
      const sellingPrice = (vPrice > 0 && vOriginal > 0) ? Math.min(vPrice, vOriginal) : (vPrice || vOriginal);
      const originalPrice = (vPrice > 0 && vOriginal > 0) ? Math.max(vPrice, vOriginal) : 0;

      // Stock info
      const stock = Number(selectedVariant.quantity || 0);
      const inStock = variants.length > 0 ? stock > 0 : true;

      return {
        productId: item.product.id,
        name: item.product.name,
        slug: item.product.slug,
        price: sellingPrice,
        originalPrice: originalPrice > sellingPrice ? originalPrice : 0,
        image: wishlistImage,
        color: colorName,
        size: selectedVariant.size || "",
        weight: selectedVariant.weight || "",
        colorCode: colorMap[colorName.trim().toLowerCase()] || colorName,
        variantIndex: 0,
        inStock: inStock,
        availableStock: stock,
        addedAt: item.createdAt,
      };
    });

    res.json({
      success: true,
      items: formattedItems,
      count: formattedItems.length,
    });
  } catch (error) {
    console.error("Error fetching wishlist:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch wishlist",
      error: error.message,
    });
  }
};

// ADD item to wishlist
exports.addToWishlist = async (req, res) => {
  const { productId, variantIndex = 0 } = req.body;

  if (!productId) {
    return res.status(400).json({
      success: false,
      message: "Product ID is required",
    });
  }

  try {
    const product = await Product.findByPk(productId, {
      attributes: ["id", "name", "variants", "images", "slug"],
    });

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      });
    }

    const alreadyExists = await Wishlist.findOne({
      where: { userId: req.userId, productId },
    });

    if (alreadyExists) {
      return res.status(400).json({
        success: false,
        message: "Product already in wishlist",
      });
    }

    // Parse variants
    let variants = [];
    try {
      variants =
        typeof product.variants === "string"
          ? JSON.parse(product.variants)
          : product.variants || [];
    } catch (err) {
      console.error("Variant parse error:", err);
    }

    const selectedVariant = variants[variantIndex] || variants[0] || {};

    // Calculate correct selling price
    const vPrice = Number(selectedVariant.price || 0);
    const vOriginal = Number(selectedVariant.originalPrice || 0);
    const sellingPrice = (vPrice > 0 && vOriginal > 0) ? Math.min(vPrice, vOriginal) : (vPrice || vOriginal);

    // Pick image
    let imagePath = null;
    if (Array.isArray(selectedVariant.images) && selectedVariant.images.length) {
      imagePath = selectedVariant.images[0].replace(`${process.env.BACKEND_URL}`, "");
    } else {
      let images = [];
      try {
        images =
          typeof product.images === "string"
            ? JSON.parse(product.images)
            : product.images || [];
      } catch { }
      imagePath = images.length ? images[0].replace(`${process.env.BACKEND_URL}`, "") : null;
    }

    const wishlistItem = await Wishlist.create({
      userId: req.userId,
      productId,
      image: imagePath,
    });

    // Stock info
    const stock = Number(selectedVariant.quantity || 0);
    const inStock = variants.length > 0 ? stock > 0 : true;

    res.status(201).json({
      success: true,
      message: "Product added to wishlist",
      item: {
        productId: product.id,
        name: product.name,
        slug: product.slug,
        price: sellingPrice,
        color: selectedVariant.color || "",
        size: selectedVariant.size || "",
        weight: selectedVariant.weight || "",
        inStock: inStock,
        availableStock: stock,
        image: imagePath
          ? `${process.env.BACKEND_URL}/${imagePath}`
          : "https://via.placeholder.com/100",
        addedAt: wishlistItem.createdAt,
      },
    });
  } catch (error) {
    console.error("Wishlist error:", error);
    res.status(500).json({
      success: false,
      message: "Failed to add to wishlist",
      error: error.message,
    });
  }
};

// REMOVE item from wishlist
exports.removeFromWishlist = async (req, res) => {
  const { productId } = req.params;

  try {
    const wishlistItem = await Wishlist.findOne({
      where: { userId: req.userId, productId },
    });

    if (!wishlistItem) {
      return res.status(404).json({
        success: false,
        message: "Product not found in wishlist",
      });
    }

    await wishlistItem.destroy();

    res.json({
      success: true,
      message: "Product removed from wishlist",
    });
  } catch (error) {
    console.error("Error removing from wishlist:", error);
    res.status(500).json({
      success: false,
      message: "Failed to remove from wishlist",
      error: error.message,
    });
  }
};

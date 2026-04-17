const express = require("express");
const router = express.Router();
const productController = require("../controller/productController");
const authMiddleware = require("../middleware/authMiddleware");
const adminMiddleware = require("../middleware/adminMiddleware");
const multer = require("multer");
const sharp = require("sharp");
const fs = require("fs");
const path = require("path");
const Product = require("../models/Product");
const { Op } = require("sequelize");

// Ensure Directories
// ----------------------
const variantDir = "uploads/variants";
const productDir = "uploads/products";
[variantDir, productDir].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Multer Configuration (Memory Storage for Sharp processing)
// ----------------------
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024, // 2MB Limit
  },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith("image/")) {
      cb(null, true);
    } else {
      cb(new Error("Only images are allowed!"), false);
    }
  },
}).any();

/**
 * Image processing middleware using Sharp
 * Compresses and resizes images before saving to disk
 */
const imageProcessingMiddleware = async (req, res, next) => {
  if (!req.files || !Array.isArray(req.files) || req.files.length === 0) {
    return next();
  }

  try {
    const processedFiles = await Promise.all(
      req.files.map(async (file) => {
        const unique = Date.now() + "-" + Math.round(Math.random() * 1e9);
        // We add .webp to ensure better compression, but keep original name part
        const filename = `${unique}-${file.originalname.split(".")[0]}.webp`;
        
        let destinationDir = "uploads/products";
        if (file.fieldname.startsWith("variantImages") || file.fieldname === "variants") {
          destinationDir = "uploads/variants";
        }

        const fullPath = path.join(process.cwd(), destinationDir, filename);

        // Process with Sharp: Resize, optimize, and save
        await sharp(file.buffer)
          .resize({ width: 1200, withoutEnlargement: true }) // Premium standard width
          .webp({ quality: 80, effort: 6 }) // High compression with 80% quality
          .toFile(fullPath);

        // Map back to Multer-like file object for existing controllers
        return {
          ...file,
          filename: filename,
          path: path.join(destinationDir, filename),
          destination: destinationDir,
        };
      })
    );

    req.files = processedFiles;
    next();
  } catch (error) {
    console.error("❌ IMAGE_TRANSFORM_ERROR:", error);
    return res.status(400).json({ 
      success: false, 
      message: "Image processing failed. Please ensure file is a valid image." 
    });
  }
};

/**
 * Global Multer Error Handler
 */
const uploadErrorHandler = (err, req, res, next) => {
  if (err instanceof multer.MulterError) {
    if (err.code === "LIMIT_FILE_SIZE") {
      return res.status(400).json({ 
        success: false, 
        message: "Maximum image size allowed is 2MB per file." 
      });
    }
    return res.status(400).json({ success: false, message: err.message });
  } else if (err) {
    return res.status(400).json({ success: false, message: err.message });
  }
  next();
};

/**
 * Middleware to group files by fieldname for complex multi-part uploads
 */
const groupFilesMiddleware = (req, res, next) => {
  if (req.files && Array.isArray(req.files)) {
    const grouped = {};
    req.files.forEach((file) => {
      if (!grouped[file.fieldname]) grouped[file.fieldname] = [];
      grouped[file.fieldname].push(file);
    });
    req.files = grouped;
  }
  next();
};

// Public Routes
// -------------------------
router.get("/", productController.getAllProducts);
router.get("/search", productController.searchProducts);
router.get("/suggestions", productController.getSearchSuggestions);
router.get("/stats", productController.getProductStats);
router.get("/:id", productController.getProductById);

// Protected Admin Routes
// -------------------------
// Protected Admin Routes
// -------------------------
router.post(
  "/",
  authMiddleware,
  adminMiddleware,
  (req, res, next) => {
    upload(req, res, (err) => uploadErrorHandler(err, req, res, next));
  },
  imageProcessingMiddleware,
  groupFilesMiddleware,
  productController.createProduct
);

router.put(
  "/:id",
  authMiddleware,
  adminMiddleware,
  (req, res, next) => {
    upload(req, res, (err) => uploadErrorHandler(err, req, res, next));
  },
  imageProcessingMiddleware,
  groupFilesMiddleware,
  productController.updateProduct
);
router.delete("/:id", authMiddleware, adminMiddleware, productController.deleteProduct);

/**
 * GET /api/products/stock-bulk?ids=1,2,3
 * Retrieves stock/availability stats for multiple products
 */
router.get('/stock-bulk', async (req, res) => {
  try {
    const { ids } = req.query;
    if (!ids) return res.json([]);

    const products = await Product.findAll({
      where: {
        id: { [Op.in]: ids.split(',').map(Number) }
      },
      attributes: ['id', 'stock', 'availability', 'reservedStock']
    });

    const result = products.map(p => {
      const reserved = p.reservedStock || {};
      const totalReserved = Object.values(reserved).reduce((a, b) => a + Number(b), 0);
      return {
        id: p.id,
        stock: p.stock || 0,
        availability: p.availability,
        totalReserved,
        available: (p.stock || 0) - totalReserved
      };
    });
    res.json(result);
  } catch (err) {
    console.error('[STOCK_BULK_ERROR]:', err.message);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
});

/**
 * Payment Webhook (Public)
 * Handles external payment provider callbacks
 */
router.post('/payment-webhook', async (req, res) => {
  try {
    // Process webhook data here
    res.status(200).json({ success: true, message: 'Webhook processed' });
  } catch (e) {
    console.error('[WEBHOOK_ERROR]:', e.message);
    res.status(200).json({ success: true }); // Always return 200 to provider
  }
});

module.exports = router;

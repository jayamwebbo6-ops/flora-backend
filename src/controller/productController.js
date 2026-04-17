const Product = require("../models/Product")
const Category = require("../models/Category")
const Color = require("../models/Color")

const { Op } = require("sequelize")
const path = require("path")
const fs = require("fs")

// Helper functions
const generateSlug = (name) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .trim();

const constructImageUrl = (imagePath, req, isVariant = false) => {
  if (!imagePath) return null;

  const BACKEND_URL = process.env.BACKEND_URL || "http://localhost:5000";
  const cleanBase = BACKEND_URL.replace(/\/+$/, '');

  // If already a full URL check if we need to migrate it to new structure
  if (imagePath.startsWith("http")) {
    // Check if it's the old absolute URL stored lacking nyraa logic
    if (imagePath.includes("/uploads/")) {
      const extractedPath = imagePath.substring(imagePath.indexOf("uploads/"));
      return `${cleanBase}/${extractedPath}`;
    }
    return imagePath;
  }

  let cleanPath = imagePath.replace(/^\/+/, '');

  // If the path is just a filename (doesn't contain a slash or starts with uploads),
  // assume it's an old direct name and prefix properly based on context
  if (!cleanPath.includes('/')) {
    cleanPath = isVariant ? `uploads/variants/${cleanPath}` : `uploads/products/${cleanPath}`;
  }

  return `${cleanBase}/${cleanPath}`;
};

const parseJsonSafely = (data, fallback = []) => {
  if (!data) return fallback;
  if (Array.isArray(data)) return data;
  if (typeof data === "object") return data;

  try {
    const parsed = JSON.parse(data);
    // ✅ FORCE ARRAY - CRITICAL FIX
    return Array.isArray(parsed) ? parsed : fallback;
  } catch {
    return fallback;
  }
};



const getAllProducts = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 12,
      search,
      category,
      brand,
      minPrice,
      maxPrice,
      availability,
      status,
      featured,
      sortBy = "createdAt",
      sortOrder = "DESC",
      size,
      material,
      cat_slug,
      style,
      color,
    } = req.query

    const offset = (parseInt(page) - 1) * parseInt(limit)
    const where = {}

    // Status filter
    if (status) {
      where.status = status
    } else {
      where.status = { [Op.ne]: "deleted" }
    }

    // Search filter
    if (search) {
      where[Op.or] = [
        { name: { [Op.like]: `%${search}%` } },
        { description: { [Op.like]: `%${search}%` } },
        { brand: { [Op.like]: `%${search}%` } },
        { cat_slug: { [Op.like]: `%${search}%` } }, // Added cat_slug search
      ]
    }

    // Category and Slug handling
    const categoryValue = category || cat_slug
    if (categoryValue) {
      if (/^\d+$/.test(categoryValue)) {
        where.categoryId = categoryValue
      } else {
        // Slug filtering handled in include below
      }
    }

    // Brand filter
    if (brand) {
      where.brand = brand;
    }

    // Featured filter
    if (featured === 'true' || featured === true) {
      where.featured = true;
    }

    // Note: Price and Discount filters are currently handled in memory 
    // after the findAndCountAll due to the complexity of the JSON variants structure.
    // In a future update, we can implement JSON_EXTRACT for database-level filtering.

    // -------------------------
    // Fetch products (AWAIT IS SAFE HERE ✅)
    // -------------------------
    const { count, rows } = await Product.findAndCountAll({
      where,
      order: [[sortBy, sortOrder.toUpperCase()]],
      limit: parseInt(limit),
      offset,
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "category", "cat_slug"],
          where: categoryValue && !/^\d+$/.test(categoryValue) ? { cat_slug: categoryValue } : undefined,
          required: !!(categoryValue && !/^\d+$/.test(categoryValue)),
        },
      ],
    })

    // Fetch colors to map hex codes
    const activeColors = await Color.findAll({ where: { isActive: true } });
    const colorMap = {};
    activeColors.forEach(c => {
      colorMap[c.name.toLowerCase()] = c.color_code;
    });

    // -------------------------
    // Transform products
    // -------------------------
    const products = rows.map((product) => {
      const productData = product.toJSON()
      productData.cat_name = product.category ? product.category.category : "Uncategorized"
      productData.categorySlug = product.category ? product.category.cat_slug : ""

      // Images - derived strictly from variants
      const variants = parseJsonSafely(productData.variants, [])
      const allVariantImg = variants.reduce((acc, v) => [...acc, ...parseJsonSafely(v.images, [])], [])
      const uniqueImages = [...new Set(allVariantImg)]

      productData.images = uniqueImages.map((img) => constructImageUrl(img, req, true))
      productData.image = productData.images[0] || null

      productData.qty = variants.reduce(
        (sum, v) => sum + Number(v.quantity || 0),
        0
      )
      productData.stock = productData.qty; // Standardize for frontend

      productData.variants = variants.map((variant) => ({
        color: variant.color || "",
        size: variant.size || "",
        weight: variant.weight || "",
        colorCode: colorMap[(variant.color || "N/A").toLowerCase()] || variant.color,
        type: variant.type || "N/A",
        price: Number(variant.price) || 0,
        originalPrice: variant.originalPrice
          ? Number(variant.originalPrice)
          : null,
        quantity: Number(variant.quantity) || 0,
        images: parseJsonSafely(variant.images, []).map((img) =>
          constructImageUrl(img, req, true)
        ),
      }))

      // ✅ Set base price for frontend display/filter (Crucial Fix)
      if (productData.variants && productData.variants.length > 0) {
        productData.price = productData.variants[0].price;
        productData.oldPrice = productData.variants[0].originalPrice;
      } else {
        productData.price = 0;
        productData.oldPrice = 0;
      }

      return productData
    })

    // -------------------------
    // Response
    // -------------------------
    res.json({
      success: true,
      data: {
        products,
        pagination: {
          currentPage: parseInt(page),
          totalPages: Math.ceil(count / limit),
          totalItems: count,
          itemsPerPage: parseInt(limit),
        },
      },
    })
  } catch (error) {
    console.error("Error fetching products:", error)
    res.status(500).json({
      success: false,
      message: "Failed to fetch products",
    })
  }
}


const getProductById = async (req, res) => {
  try {
    const { id } = req.params
    const isNumeric = /^\d+$/.test(id)

    const product = await Product.findOne({
      where: isNumeric ? { id } : { slug: id },
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "category", "cat_slug"],
          required: false,
        },
      ],
    })

    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      })
    }

    const productData = product.toJSON()
    productData.category = product.category ? product.category.category : "Uncategorized"
    productData.categorySlug = product.category ? product.category.cat_slug : ""

    // Fetch colors to map hex codes (Robust Mapping)
    const activeColors = await Color.findAll({ where: { isActive: true } });
    const colorMap = {};
    activeColors.forEach(c => {
      colorMap[c.name.trim().toLowerCase()] = c.color_code;
    });

    // -------------------------
    // Product images - derived strictly from variants
    // -------------------------
    const variants = parseJsonSafely(productData.variants, [])
    const allVariantImg = variants.reduce((acc, v) => [...acc, ...parseJsonSafely(v.images, [])], [])
    const uniqueImages = [...new Set(allVariantImg)]

    productData.images = uniqueImages.map((img) => constructImageUrl(img, req, true))
    productData.image = productData.images[0] || null
    productData.secondaryImage = productData.images[1] || null


    // -------------------------
    // ✅ Variants (Already parsed above)
    // -------------------------


    // ✅ ADD THIS: total quantity calculation
    const qty = variants.reduce(
      (sum, v) => sum + Number(v.quantity || 0),
      0
    )

    // ✅ ADD THIS LINE
    // ✅ Ensure consistent quantity/stock fields
    productData.qty = qty
    productData.stock = qty

    productData.variants = variants.map((variant) => {
      const rawImages = parseJsonSafely(variant.images, [])

      const normalizedImages = rawImages.map((img) =>
        constructImageUrl(img, req, true)
      )

      return {
        color: variant.color || "",
        colorCode: colorMap[(variant.color || "").trim().toLowerCase()] || variant.color,
        size: variant.size || "",
        weight: variant.weight || "",
        type: variant.type || "N/A",
        price: Number.parseFloat(variant.price) || 0,
        originalPrice: variant.originalPrice
          ? Number.parseFloat(variant.originalPrice)
          : null,
        quantity: Number.parseInt(variant.quantity) || 0,
        images: normalizedImages,
      }
    })

    // ✅ Standardize top-level price fields (Match with getAllProducts)
    if (productData.variants && productData.variants.length > 0) {
      productData.price = productData.variants[0].price;
      productData.oldPrice = productData.variants[0].originalPrice;
    } else {
      productData.price = 0;
      productData.oldPrice = 0;
    }

    const specifications = parseJsonSafely(productData.specifications, [])
    productData.specifications = specifications.map((spec) => ({
      fabric: spec.Fabric || spec.fabric || "N/A",
      ...spec,
    }))

    // -------------------------
    // Category fields
    // -------------------------
    if (productData.category) {
      productData.cat_slug =
        productData.category.cat_slug || productData.cat_slug
      productData.categoryName = productData.category.category
    }

    await product.increment("viewCount")

    res.json({
      success: true,
      data: productData,
    })
  } catch (error) {
    console.error("Error fetching product:", error)
    res.status(500).json({
      success: false,
      message: "Failed to fetch product",
      error: error.message,
    })
  }
}

const createProduct = async (req, res) => {
  try {
    const productData = { ...req.body };

    // -------------------------
    // Validate required fields
    // -------------------------
    if (
      !productData.name ||
      !productData.categoryId ||
      !productData.variants
    ) {
      return res.status(400).json({
        success: false,
        message: "Name, categoryId, and variants are required",
      });
    }

    // -------------------------
    // Validate category
    // -------------------------
    const category = await Category.findByPk(productData.categoryId);
    if (!category) {
      return res.status(400).json({
        success: false,
        message: `Invalid categoryId: ${productData.categoryId}`,
      });
    }
    productData.cat_slug = category.cat_slug;

    // -------------------------
    // Generate unique slug
    // -------------------------
    productData.slug = productData.slug || generateSlug(productData.name);
    const existingSlug = await Product.findOne({ where: { slug: productData.slug } });
    if (existingSlug) {
      productData.slug = `${productData.slug}-${Date.now()}`;
    }

    // ========================
    // ✅ IMPROVED IMAGE HANDLING
    // ========================
    const BACKEND_URL = process.env.BACKEND_URL || `${req.protocol}://${req.get("host")}`;

    // Helper: Normalize image URLs
    const normalizeImageUrl = (img) => {
      if (!img) return null;
      if (img.startsWith("http")) return img;
      if (img.startsWith("uploads/")) return `${BACKEND_URL}/${img}`;
      return `${BACKEND_URL}/uploads/products/${img}`;
    };

    // ========================
    // ✅ VARIANT HANDLING
    // ========================
    let variants = [];
    try {
      variants = typeof productData.variants === "string"
        ? JSON.parse(productData.variants)
        : (productData.variants || []);
    } catch (e) {
      console.error("Failed to parse variants string:", e);
    }

    variants = variants.map((variant, index) => {

      const variantField = `variantImages_${index}`;
      let variantImages = [];

      // ✅ Step 1: Add newly uploaded variant images - Store ONLY relative paths
      if (req.files?.[variantField] && Array.isArray(req.files[variantField])) {
        variantImages = req.files[variantField].map((file) => {
          // ✅ Store ONLY relative path
          const relativePath = `uploads/variants/${file.filename}`;
          console.log(`✅ Variant ${index} image saved: ${relativePath}`);
          return relativePath;
        });
      }

      // ✅ Step 2: Fallback - Process variant.images if provided (extract relative path only)
      if (variantImages.length === 0 && Array.isArray(variant.images)) {
        variantImages = variant.images
          .map((img) => {
            if (!img) return null;
            // If it's a full URL, extract the path
            if (img.startsWith("http")) {
              const match = img.match(/uploads\/.*$/);
              return match ? match[0] : null;
            }
            // If already relative path, keep it
            return img.startsWith("uploads/") ? img : null;
          })
          .filter(Boolean);
        if (variantImages.length > 0) {
          console.log(`📸 Variant ${index} has ${variantImages.length} relative paths`);
        }
      }

      return {
        ...variant,
        images: variantImages,
      };
    });

    productData.variants = variants.map((variant) => ({
      color: variant.color || "",
      size: variant.size || "",
      weight: variant.weight || "",
      type: variant.type || "",
      price: Number.parseFloat(variant.price) || 0,
      originalPrice: variant.originalPrice ? Number.parseFloat(variant.originalPrice) : null,
      quantity: Number.parseInt(variant.quantity) || 0,
      images: variant.images || [], // ✅ Ensure images is always an array
    }));

    // ========================
    // ✅ IMPROVED SPECIFICATIONS PARSING
    // ========================
    if (typeof productData.specifications === "string") {
      try {
        productData.specifications = JSON.parse(productData.specifications);
      } catch (err) {
        console.error("❌ Invalid specifications JSON:", err);
        return res.status(400).json({
          success: false,
          message: "Invalid specifications JSON",
        });
      }
    }

    productData.specifications = Array.isArray(productData.specifications)
      ? productData.specifications.map((spec) => {
        // If it's the frontend format { name: "Fabric", value: "Silk" }
        if (spec.name && spec.value !== undefined) {
          return { [spec.name]: spec.value };
        }
        // If it's already an object { Fabric: "Silk" }
        return spec;
      })
      : [];

    // -------------------------
    // SEO fields
    // -------------------------
    productData.seoTitle = productData.metaTitle || productData.seoTitle;
    productData.metaKeywords = productData.keywords || productData.metaKeywords;
    delete productData.metaTitle;
    delete productData.keywords;

    productData.featured =
      productData.featured === "true" || productData.featured === true;

    // Sync top-level stock from variants
    if (productData.variants && productData.variants.length > 0) {
      productData.stock = productData.variants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);
    } else {
      productData.stock = 0;
    }

    // -------------------------
    // Safety check: Never try to manually set the id
    // -------------------------
    delete productData.id;
    delete productData.ID;

    const product = await Product.create(productData);


    res.status(201).json({
      success: true,
      message: "Product created successfully",
      data: {
        id: product.id,
        name: product.name,
        images: Array.isArray(product.images)
          ? product.images.map(img => constructImageUrl(img, req))
          : [],
        variants: productData.variants.map((v, idx) => ({
          color: v.color,
          size: v.size,
          images: Array.isArray(v.images)
            ? v.images.map(img => constructImageUrl(img, req, true))
            : [],
        })),
      },
    });
  } catch (error) {
    console.error("❌ Error creating product:", error);

    // Delete uploaded files on failure
    if (req.files) {
      Object.values(req.files).flat().forEach((file) => {
        const filePath = path.join(__dirname, "..", file.path);
        fs.unlink(filePath, () => { });
      });
    }

    res.status(500).json({
      success: false,
      message: `Failed to create product: ${error.message}`,
    });
  }
};

// Update product with image upload
const updateProduct = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = { ...req.body };

    let product = await Product.findByPk(id);
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found"
      });
    }

    // Main product images deprecated
    updateData.images = [];
    updateData.image = null;
    updateData.secondaryImage = null;


    // ========================
    // ✅ VARIANTS HANDLING
    // ========================
    if (updateData.variants) {
      try {
        let variants = typeof updateData.variants === "string"
          ? JSON.parse(updateData.variants)
          : updateData.variants;

        // Load OLD variants to detect replaced images
        const oldVariants = parseJsonSafely(product.variants, []);

        // Helper to extract relative path from stored image value
        const toRelative = (img) => {
          if (!img) return null;
          if (img.startsWith("http")) {
            const match = img.match(/uploads\/.*$/);
            return match ? match[0] : null;
          }
          return img.startsWith("uploads/") ? img : null;
        };

        // Helper to safely delete a variant image file
        const safeDeleteVariantFile = (imgPath) => {
          if (!imgPath) return;
          const relative = toRelative(imgPath);
          if (!relative) return;
          const fullPath = path.resolve(relative);
          if (fs.existsSync(fullPath)) {
            fs.unlink(fullPath, (err) => {
              if (err) console.error("Error deleting old variant image:", err);
            });
          }
        };

        updateData.variants = variants.map((variant, vIndex) => {
          // Load OLD variants to detect replaced images
          const oldVariant = oldVariants[vIndex];
          const oldImages = oldVariant
            ? parseJsonSafely(oldVariant.images, []).map(toRelative).filter(Boolean)
            : [];

          // The frontend sends an ORDERED array with:
          //   - existing URL strings (kept images)
          //   - '__UPLOAD__' markers (positions where new files should go)
          const orderedSlots = Array.isArray(variant.images) ? variant.images : [];
          const uploadedFiles = req.files?.[`variantImages_${vIndex}`] || [];

          // Map __UPLOAD__ markers to uploaded files IN ORDER
          let fileIdx = 0;
          const variantImages = orderedSlots.map(slot => {
            if (slot === '__UPLOAD__') {
              const file = uploadedFiles[fileIdx++];
              return file ? `uploads/variants/${file.filename}` : null;
            }
            return toRelative(slot); // existing URL → relative path
          }).filter(Boolean); // remove any null gaps

          // Delete images the user explicitly removed
          // (any old image that is no longer in the final variantImages list)
          const finalSet = new Set(variantImages);
          oldImages.forEach(img => {
            if (!finalSet.has(img)) {
              safeDeleteVariantFile(img);
            }
          });

          return {
            color: variant.color || "",
            size: variant.size || "",
            weight: variant.weight || "",
            type: variant.type || "",
            price: Number.parseFloat(variant.price) || 0,
            originalPrice: variant.originalPrice ? Number.parseFloat(variant.originalPrice) : null,
            quantity: Number.parseInt(variant.quantity) || 0,
            images: variantImages,
          };
        });
      } catch (err) {
        console.error("❌ Error parsing variants:", err);
      }
    }

    // ========================
    // ✅ SPECIFICATIONS HANDLING
    // ========================
    if (updateData.specifications) {
      try {
        const specs = typeof updateData.specifications === "string"
          ? JSON.parse(updateData.specifications)
          : updateData.specifications;

        updateData.specifications = Array.isArray(specs)
          ? specs.map((spec) => {
            if (spec.name && spec.value !== undefined) {
              return { [spec.name]: spec.value };
            }
            return spec;
          })
          : [];
      } catch (err) {
        console.error("❌ Error parsing specifications:", err);
      }
    }

    // Always sync top-level stock if variants are provided
    if (updateData.variants && updateData.variants.length > 0) {
      updateData.stock = updateData.variants.reduce((sum, v) => sum + (Number(v.quantity) || 0), 0);
    }

    await product.update(updateData);
    await product.reload();


    const formattedData = product.toJSON();

    // Map images back to full URLs for response
    formattedData.images = parseJsonSafely(formattedData.images, []).map(img => constructImageUrl(img, req));
    formattedData.variants = parseJsonSafely(formattedData.variants, []).map(v => ({
      ...v,
      images: parseJsonSafely(v.images, []).map(img => constructImageUrl(img, req, true))
    }));
    formattedData.specifications = parseJsonSafely(formattedData.specifications, []);

    res.json({
      success: true,
      message: "Product updated successfully",
      data: formattedData
    });

  } catch (error) {
    console.error("❌ UPDATE_ERROR:", error);
    res.status(500).json({ success: false, message: error.message });
  }
};


// Delete product
const deleteProduct = async (req, res) => {
  try {
    const { id } = req.params

    const product = await Product.findByPk(id)
    if (!product) {
      return res.status(404).json({
        success: false,
        message: "Product not found",
      })
    }

    // Helper to safely delete a file from the uploads directory
    const safeDeleteFile = (filePath) => {
      if (!filePath) return;
      // Strip full URL prefix if stored as absolute URL
      let relativePath = filePath;
      if (filePath.startsWith("http")) {
        const match = filePath.match(/uploads\/.*$/);
        if (!match) return;
        relativePath = match[0];
      }
      const fullPath = path.resolve(relativePath);
      if (fs.existsSync(fullPath)) {
        fs.unlink(fullPath, (err) => {
          if (err) console.error("Error deleting file:", err);
        });
      }
    };

    // Delete top-level product images (legacy)
    const images = parseJsonSafely(product.images, []);
    images.forEach(safeDeleteFile);

    // Delete ALL variant images (main storage location)
    const variants = parseJsonSafely(product.variants, []);
    variants.forEach((variant) => {
      const variantImages = parseJsonSafely(variant.images, []);
      variantImages.forEach(safeDeleteFile);
    });

    await product.destroy();

    res.json({
      success: true,
      message: "Product deleted successfully",
    })
  } catch (error) {
    console.error("Error deleting product:", error)
    res.status(500).json({
      success: false,
      message: "Failed to delete product",
      error: error.message,
    })
  }
}

// Search products
const searchProducts = async (req, res) => {
  try {
    const { q, limit = 10 } = req.query

    if (!q) {
      return res.status(400).json({
        success: false,
        message: "Search query is required",
      })
    }

    const products = await Product.findAll({
      where: {
        [Op.or]: [
          { name: { [Op.like]: `%${q}%` } },
          { description: { [Op.like]: `%${q}%` } },
          { brand: { [Op.like]: `%${q}%` } },
          { cat_slug: { [Op.like]: `%${q}%` } },
        ],
        status: "active",
      },
      limit: Number.parseInt(limit),
      attributes: ["id", "name", "slug", "brand", "cat_slug", "images", "variants", "specifications"],
      order: [["salesCount", "DESC"]],
      include: [
        {
          model: Category,
          as: "category",
          attributes: ["id", "category", "cat_slug"],
          required: false,
        },
      ],
    })

    const transformedProducts = products.map((product) => {
      const productData = product.toJSON()

      // Images derived strictly from variants
      const variants = parseJsonSafely(productData.variants, [])
      const allVariantImg = variants.reduce((acc, v) => [...acc, ...parseJsonSafely(v.images, [])], [])
      const uniqueImages = [...new Set(allVariantImg)]
      productData.images = uniqueImages.map((img) => constructImageUrl(img, req, true))


      // Parse variants and specifications
      productData.variants = parseJsonSafely(productData.variants, [])
      productData.specifications = parseJsonSafely(productData.specifications, [])

      return productData
    })

    res.json({
      success: true,
      data: transformedProducts,
    })
  } catch (error) {
    console.error("Error searching products:", error)
    res.status(500).json({
      success: false,
      message: "Failed to search products",
      error: error.message,
    })
  }
}

// Get product statistics
const getProductStats = async (req, res) => {
  try {
    const totalProducts = await Product.count()
    const activeProducts = await Product.count({ where: { status: "active" } })
    const outOfStockProducts = await Product.count({ where: { availability: "out_of_stock" } })
    const featuredProducts = await Product.count({ where: { featured: true } })

    const lowStockProducts = await Product.count({
      where: {
        stock: { [Op.lte]: Product.sequelize.col("lowStockThreshold") },
      },
    })

    const topSellingProducts = await Product.findAll({
      order: [["salesCount", "DESC"]],
      limit: 10,
      attributes: ["id", "name", "salesCount", "images"],
    })

    const productsByCategory = await Product.findAll({
      attributes: ["cat_slug", [Product.sequelize.fn("COUNT", Product.sequelize.col("id")), "count"]],
      group: ["cat_slug"],
      order: [[Product.sequelize.literal("count"), "DESC"]],
    })

    res.json({
      success: true,
      data: {
        overview: {
          totalProducts,
          activeProducts,
          outOfStockProducts,
          featuredProducts,
          lowStockProducts,
        },
        topSellingProducts,
        productsByCategory,
      },
    })
  } catch (error) {
    console.error("Error fetching product stats:", error)
    res.status(500).json({
      success: false,
      message: "Failed to fetch product stats",
    })
  }
}

/**
 * NEW: Get categorized search suggestions (Products, Brands, Categories)
 */
const getSearchSuggestions = async (req, res) => {
  try {
    const { q } = req.query;
    if (!q || q.length < 1) {
      return res.json({ success: true, data: { products: [], brands: [], categories: [] } });
    }

    const query = `%${q}%`;

    // 1. Fetch Matching Products
    const products = await Product.findAll({
      where: {
        name: { [Op.like]: query },
        status: 'active'
      },
      limit: 5,
      attributes: ['id', 'name', 'slug', 'variants']
    });

    // 2. Fetch Matching Unique Brands
    const brands = await Product.findAll({
      where: {
        brand: { [Op.like]: query },
        status: 'active'
      },
      attributes: [[Product.sequelize.fn('DISTINCT', Product.sequelize.col('brand')), 'brand']],
      limit: 3,
      raw: true
    });

    // 3. Fetch Matching Categories
    const categories = await Category.findAll({
      where: {
        category: { [Op.like]: query }
      },
      limit: 3,
      attributes: ['id', 'category', 'cat_slug']
    });

    // Process product images for the suggestions
    const processedProducts = products.map(p => {
      const json = p.toJSON();
      const variants = parseJsonSafely(json.variants, []);
      const allVImg = variants.reduce((acc, v) => [...acc, ...parseJsonSafely(v.images, [])], []);
      json.image = constructImageUrl(allVImg[0], req, true) || null;
      return json;
    });

    res.json({
      success: true,
      data: {
        products: processedProducts,
        brands: brands.filter(b => b.brand).map(b => b.brand),
        categories: categories.map(c => ({ id: c.id, name: c.category, slug: c.cat_slug }))
      }
    });

  } catch (error) {
    console.error("Search suggestions error:", error);
    res.status(500).json({ success: false, message: "Server error" });
  }
};

module.exports = {
  getAllProducts,
  getProductById,
  createProduct,
  updateProduct,
  deleteProduct,
  searchProducts,
  getProductStats,
  getSearchSuggestions
}

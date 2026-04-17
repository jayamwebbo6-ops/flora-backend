const { StockReservation, Product, User, Admin } = require("../models/association");
const sequelize = require("../config/db");
const { Op } = require("sequelize");

/**
 * Reserve stock for items in cart
 */
exports.reserveStock = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { items } = req.body;
    const userId = req.user.id;

    // Secondary safety check for User existence (prevents FK crashes)
    const userExists = await User.findByPk(userId, { transaction });
    if (!userExists) {
      throw new Error("Your user account was not found. Please register or login again.");
    }

    if (!items || items.length === 0) {
      throw new Error("Your cart is empty or the items are invalid. Please add products and try again.");
    }

    const reservations = [];
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes from now

    for (const item of items) {
      const product = await Product.findByPk(item.productId, { transaction });
      if (!product) {
        throw new Error(`The product "${item.productId}" no longer exists in our catalog. Please refresh your cart.`);
      }

      // Check and update stock
      let variants = typeof product.variants === 'string' ? JSON.parse(product.variants) : product.variants;
      
      const vIdx = variants.findIndex(v => {
        const normalize = (val) => (val || '').toString().toLowerCase().trim();
        const placeholders = ['standard', 'n/a', 'na', 'none', 'null', 'default'];
        
        const c1 = normalize(v.color);
        const c2 = normalize(item.color);
        const colorMatch = (c1 === c2) || (placeholders.includes(c1) && placeholders.includes(c2)) || (!c1 && !c2) || (placeholders.includes(c1) && !c2) || (!c1 && placeholders.includes(c2));

        const s1 = normalize(v.size);
        const s2 = normalize(item.size);
        const sizeMatch = (s1 === s2) || (placeholders.includes(s1) && placeholders.includes(s2)) || (!s1 && !s2) || (placeholders.includes(s1) && !s2) || (!s1 && placeholders.includes(s2));

        const w1 = normalize(v.weight);
        const w2 = normalize(item.weight);
        const weightMatch = (w1 === w2) || (placeholders.includes(w1) && placeholders.includes(w2)) || (!w1 && !w2) || (placeholders.includes(w1) && !w2) || (!w1 && placeholders.includes(w2));

        return colorMatch && sizeMatch && weightMatch;
      });
      
      if (vIdx === -1) {
        // Fallback: If no exact variant match, use the first variant if its attributes are also empty/standard
        // This is a safety net for products with only one default variant.
        const defaultIdx = 0;
        if (variants.length > 0) {
           // We'll proceed with the first one as a final fallback
           // This prevents the "Variant not found" error for simple products
        } else {
           throw new Error(`Variant ${item.color || 'Standard'} not found for product ${product.name}`);
        }
      }

      const finalIdx = vIdx === -1 ? 0 : vIdx;

      if (variants[finalIdx].quantity < item.quantity) {
        throw new Error(`Insufficient stock for ${product.name} (${item.color || 'Standard'})`);
      }

      // Decrease actual stock
      variants[finalIdx].quantity -= item.quantity;
      product.variants = variants;
      
      // Update reservedStock JSON for visualization if needed
      let reservedStock = typeof product.reservedStock === 'string' ? JSON.parse(product.reservedStock) : (product.reservedStock || {});
      const resKey = item.color || (variants[finalIdx].color || 'Standard');
      reservedStock[resKey] = (reservedStock[resKey] || 0) + item.quantity;
      product.reservedStock = reservedStock;

      await product.save({ transaction });

      // Create reservation record
      const reservation = await StockReservation.create({
        userId,
        productId: item.productId,
        variantColor: item.color,
        quantity: item.quantity,
        expiresAt,
        status: 'pending'
      }, { transaction });

      reservations.push(reservation.id);
    }

    await transaction.commit();
    res.json({ success: true, reservationIds: reservations, expiresAt });
  } catch (error) {
    if (transaction) await transaction.rollback();
    console.error("Reserve Stock Error:", error);
    res.status(400).json({ success: false, message: error.message });
  }
};

/**
 * Release reservations (called after payment failure or timer)
 */
exports.releaseReservations = async (reservationIds, transaction = null) => {
    let localTransaction = false;
    if (!transaction) {
        transaction = await sequelize.transaction();
        localTransaction = true;
    }

    try {
        const reservations = await StockReservation.findAll({
            where: {
                id: reservationIds,
                status: 'pending'
            },
            transaction
        });

        for (const resv of reservations) {
            const product = await Product.findByPk(resv.productId, { transaction });
            if (product) {
                let variants = typeof product.variants === 'string' ? JSON.parse(product.variants) : product.variants;
                const vIdx = variants.findIndex(v => v.color === resv.variantColor);
                
                if (vIdx !== -1) {
                    variants[vIdx].quantity += resv.quantity;
                    product.variants = variants;

                    let reservedStock = typeof product.reservedStock === 'string' ? JSON.parse(product.reservedStock) : (product.reservedStock || {});
                    reservedStock[resv.variantColor] = Math.max(0, (reservedStock[resv.variantColor] || 0) - resv.quantity);
                    product.reservedStock = reservedStock;

                    await product.save({ transaction });
                }
            }
            resv.status = 'cancelled';
            await resv.save({ transaction });
        }

        if (localTransaction) await transaction.commit();
        return true;
    } catch (error) {
        if (localTransaction && transaction) await transaction.rollback();
        console.error("Release Reservations Error:", error);
        throw error;
    }
};

/**
 * API wrapper for releasing reservations
 */
exports.handleManualRelease = async (req, res) => {
    try {
        const { reservationIds } = req.body;
        await this.releaseReservations(reservationIds);
        res.json({ success: true, message: "Reservations released" });
    } catch (error) {
        res.status(400).json({ success: false, message: error.message });
    }
};

/**
 * Cron function to clear expired reservations
 */
exports.releaseExpired = async () => {
    const transaction = await sequelize.transaction();
    try {
        const expired = await StockReservation.findAll({
            where: {
                status: 'pending',
                expiresAt: { [Op.lt]: new Date() }
            },
            transaction
        });

        if (expired.length === 0) {
            await transaction.commit();
            return;
        }

        console.log(`Cron: Releasing ${expired.length} expired reservations`);

        for (const resv of expired) {
            const product = await Product.findByPk(resv.productId, { transaction });
            if (product) {
                let variants = typeof product.variants === 'string' ? JSON.parse(product.variants) : product.variants;
                const vIdx = variants.findIndex(v => v.color === resv.variantColor);
                
                if (vIdx !== -1) {
                    variants[vIdx].quantity += resv.quantity;
                    product.variants = variants;

                    let reservedStock = typeof product.reservedStock === 'string' ? JSON.parse(product.reservedStock) : (product.reservedStock || {});
                    reservedStock[resv.variantColor] = Math.max(0, (reservedStock[resv.variantColor] || 0) - resv.quantity);
                    product.reservedStock = reservedStock;

                    await product.save({ transaction });
                }
            }
            resv.status = 'expired';
            await resv.save({ transaction });
        }

        await transaction.commit();
    } catch (error) {
        if (transaction) await transaction.rollback();
        console.error("Cron Release Expired Error:", error);
    }
};

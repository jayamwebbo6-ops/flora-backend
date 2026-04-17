const Size = require('../models/Size');

// Get all sizes
exports.getAllSizes = async (req, res) => {
    try {
        const sizes = await Size.findAll({
            order: [['sortOrder', 'ASC'], ['createdAt', 'DESC']]
        });
        res.status(200).json({
            success: true,
            data: sizes
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error fetching sizes",
            error: error.message
        });
    }
};

// Create a new size
exports.createSize = async (req, res) => {
    try {
        let { name, isActive, sortOrder } = req.body;

        if (sortOrder === undefined || sortOrder === null || sortOrder === '') {
            const maxOrder = await Size.max('sortOrder');
            sortOrder = (maxOrder || 0) + 1;
        }

        const size = await Size.create({
            name,
            isActive,
            sortOrder
        });
        res.status(201).json({
            success: true,
            message: "Size created successfully",
            data: size
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error creating size",
            error: error.message
        });
    }
};

// Update a size
exports.updateSize = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, isActive, sortOrder } = req.body;
        
        const size = await Size.findByPk(id);
        if (!size) {
            return res.status(404).json({
                success: false,
                message: "Size not found"
            });
        }

        await size.update({
            name,
            isActive,
            sortOrder
        });

        res.status(200).json({
            success: true,
            message: "Size updated successfully",
            data: size
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error updating size",
            error: error.message
        });
    }
};

// Delete a size
exports.deleteSize = async (req, res) => {
    try {
        const { id } = req.params;
        const size = await Size.findByPk(id);
        if (!size) {
            return res.status(404).json({
                success: false,
                message: "Size not found"
            });
        }

        await size.destroy();
        res.status(200).json({
            success: true,
            message: "Size deleted successfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error deleting size",
            error: error.message
        });
    }
};

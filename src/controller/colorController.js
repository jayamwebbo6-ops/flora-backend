const Color = require('../models/Color');

// Get all colors
exports.getAllColors = async (req, res) => {
    try {
        const colors = await Color.findAll({
            order: [['sortOrder', 'ASC'], ['createdAt', 'DESC']]
        });
        res.status(200).json({
            success: true,
            data: colors
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error fetching colors",
            error: error.message
        });
    }
};

// Create a new color
exports.createColor = async (req, res) => {
    try {
        let { name, color_code, isActive, sortOrder } = req.body;

        // Automatically determine next sortOrder if not provided
        if (sortOrder === undefined || sortOrder === null || sortOrder === '') {
            const maxOrder = await Color.max('sortOrder');
            sortOrder = (maxOrder || 0) + 1;
        }

        const color = await Color.create({
            name,
            color_code,
            isActive,
            sortOrder
        });
        res.status(201).json({
            success: true,
            message: "Color created successfully",
            data: color
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error creating color",
            error: error.message
        });
    }
};

// Update a color
exports.updateColor = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, color_code, isActive, sortOrder } = req.body;
        
        const color = await Color.findByPk(id);
        if (!color) {
            return res.status(404).json({
                success: false,
                message: "Color not found"
            });
        }

        await color.update({
            name,
            color_code,
            isActive,
            sortOrder
        });

        res.status(200).json({
            success: true,
            message: "Color updated successfully",
            data: color
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error updating color",
            error: error.message
        });
    }
};

// Delete a color
exports.deleteColor = async (req, res) => {
    try {
        const { id } = req.params;
        const color = await Color.findByPk(id);
        if (!color) {
            return res.status(404).json({
                success: false,
                message: "Color not found"
            });
        }

        await color.destroy();
        res.status(200).json({
            success: true,
            message: "Color deleted successfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error deleting color",
            error: error.message
        });
    }
};

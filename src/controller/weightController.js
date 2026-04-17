const Weight = require('../models/Weight');

// Get all weights
exports.getAllWeights = async (req, res) => {
    try {
        const weights = await Weight.findAll({
            order: [['sortOrder', 'ASC'], ['createdAt', 'DESC']]
        });
        res.status(200).json({
            success: true,
            data: weights
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error fetching weights",
            error: error.message
        });
    }
};

// Create a new weight
exports.createWeight = async (req, res) => {
    try {
        let { name, isActive, sortOrder } = req.body;

        if (sortOrder === undefined || sortOrder === null || sortOrder === '') {
            const maxOrder = await Weight.max('sortOrder');
            sortOrder = (maxOrder || 0) + 1;
        }

        const weight = await Weight.create({
            name,
            isActive,
            sortOrder
        });
        res.status(201).json({
            success: true,
            message: "Weight created successfully",
            data: weight
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error creating weight",
            error: error.message
        });
    }
};

// Update a weight
exports.updateWeight = async (req, res) => {
    try {
        const { id } = req.params;
        const { name, isActive, sortOrder } = req.body;
        
        const weight = await Weight.findByPk(id);
        if (!weight) {
            return res.status(404).json({
                success: false,
                message: "Weight not found"
            });
        }

        await weight.update({
            name,
            isActive,
            sortOrder
        });

        res.status(200).json({
            success: true,
            message: "Weight updated successfully",
            data: weight
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error updating weight",
            error: error.message
        });
    }
};

// Delete a weight
exports.deleteWeight = async (req, res) => {
    try {
        const { id } = req.params;
        const weight = await Weight.findByPk(id);
        if (!weight) {
            return res.status(404).json({
                success: false,
                message: "Weight not found"
            });
        }

        await weight.destroy();
        res.status(200).json({
            success: true,
            message: "Weight deleted successfully"
        });
    } catch (error) {
        res.status(500).json({
            success: false,
            message: "Error deleting weight",
            error: error.message
        });
    }
};

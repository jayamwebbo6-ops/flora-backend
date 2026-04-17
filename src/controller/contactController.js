const nodemailer = require('nodemailer');
const { Admin } = require('../models/association');

/**
 * Handle Contact Us Form Submission
 * Sends an email to all active admins
 */
exports.submitContactForm = async (req, res) => {
    try {
        const { name, email, subject, message } = req.body;

        if (!name || !email || !subject || !message) {
            return res.status(400).json({ success: false, message: 'Please fill all fields' });
        }

        // 1. Fetch admin emails
        let adminEmail;
        const admin = await Admin.findOne({ order: [['id', 'ASC']] });
        
        if (!admin || !admin.email) {
            adminEmail = process.env.EMAIL_USER;
        } else {
            adminEmail = admin.email;
        }

        // 2. Setup NodeMailer transporter
        const transporter = nodemailer.createTransport({
            service: 'gmail',
            auth: {
                user: process.env.EMAIL_USER,
                pass: process.env.EMAIL_PASS
            }
        });

        // 3. Email Options
        const mailOptions = {
            from: `"${name}" <${email}>`,
            to: adminEmail,
            subject: `Contact Form: ${subject}`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
                    <h2 style="color: #42613E;">New Contact Message</h2>
                    <p><strong>From:</strong> ${name} (${email})</p>
                    <p><strong>Subject:</strong> ${subject}</p>
                    <hr style="border: 0; border-top: 1px solid #eee;">
                    <p style="white-space: pre-wrap;">${message}</p>
                </div>
            `
        };

        // 4. Send Email
        await transporter.sendMail(mailOptions);

        res.json({ success: true, message: 'Your message has been sent to the admin. We will get back to you soon.' });

    } catch (error) {
        console.error('Contact Form Error:', error);
        res.status(500).json({ success: false, message: 'Internal Server Error. Please try again later.' });
    }
};

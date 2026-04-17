const fs = require("fs");
const path = require("path");

const generateOrderConfirmationEmail = ({ order, user, items }) => {
  const attachments = [];
  const baseUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(
    /\/+$/,
    "",
  );
  const backendUrl = (
    process.env.BACKEND_URL || "http://localhost:5000"
  ).replace(/\/+$/, "");

  const formatCurrency = (amount) =>
    `₹${Number(amount || 0).toLocaleString("en-IN")}`;

  // 1. Resolve Item image Attachments
  const resolveItemImage = (imgPath, index) => {
    try {
      if (!imgPath) return null;

      let relativePath = imgPath;
      const isLocalUrl =
        imgPath.startsWith("http") &&
        (imgPath.includes("localhost") ||
          imgPath.includes("127.0.0.1") ||
          (backendUrl && imgPath.includes(backendUrl)));

      if (isLocalUrl) {
        try {
          const url = new URL(imgPath);
          relativePath = url.pathname;
          const idx = relativePath.indexOf("/uploads");
          if (idx !== -1) relativePath = relativePath.substring(idx);
        } catch (e) {
          const idx = imgPath.indexOf("/uploads");
          if (idx !== -1) relativePath = imgPath.substring(idx);
        }
      } else if (
        imgPath.startsWith("http://") ||
        imgPath.startsWith("https://")
      ) {
        return { src: imgPath, cid: null }; // External URL
      }

      const uploadsRoot = path.join(__dirname, "..", "..", "uploads");
      const cleanPath = relativePath
        .replace(/^\/+uploads\/+/i, "")
        .replace(/^uploads\/+/i, "")
        .replace(/^\/+/, "");
      const absPath = path.join(uploadsRoot, cleanPath);

      if (fs.existsSync(absPath)) {
        const cid = `item-img-${index}`;
        attachments.push({
          filename: `item-${index}${path.extname(absPath)}`,
          path: absPath,
          cid: cid,
        });
        return { src: `cid:${cid}`, cid: cid };
      }
      return null;
    } catch (e) {
      return null;
    }
  };

  // Build item rows
  const itemRows = items
    .map((item, idx) => {
      const productName = item.product?.name || item.name || "Product";
      const isValid = (val) => val && !['standard', 'n/a', 'na', 'none', 'null', 'default', 'standard color'].includes(val.toString().toLowerCase().trim());

      const color = isValid(item.color) ? item.color : "";
      const size = isValid(item.size) ? item.size : "";
      const weight = isValid(item.weight) ? item.weight : "";
      
      const quantity = item.quantity || 1;
      const price = Number(item.price || 0);
      const total = price * quantity;

      const imgInfo = resolveItemImage(item.image, idx);

      return `
        <tr>
          <td style="padding: 16px 0; border-bottom: 1px solid #f0f0f0;">
            <table border="0" cellpadding="0" cellspacing="0" width="100%">
              <tr>
                <td width="72" valign="top">
                  ${
                    imgInfo?.src
                      ? `<img src="${imgInfo.src}" alt="${productName}" width="64" height="64"
                        style="object-fit:cover; border-radius:6px; border:1px solid #eee;" />`
                      : `<div style="width:64px;height:64px;background:#f0f0f0;border-radius:6px;"></div>`
                  }
                </td>
                <td valign="top" style="padding-left: 12px;">
                  <p style="margin:0 0 4px 0; font-weight:600; color:#222; font-size:14px;">${productName}</p>
                  ${(color || size || weight) ? `
                    <p style="margin:0 0 4px 0; color:#888; font-size:11px;">
                      ${[color, size, weight].filter(Boolean).join(' / ')}
                    </p>
                  ` : ""}
                  <p style="margin:0; color:#888; font-size:12px;">QTY ${quantity}</p>
                </td>
                <td valign="top" align="right">
                  <p style="margin:0; font-weight:700; color:#42613E; font-size:14px;">${formatCurrency(total)}</p>
                </td>
              </tr>
            </table>
          </td>
        </tr>`;
    })
    .join("");

  // Calculate true subtotal from items
  const subtotal = items.reduce((sum, item) => sum + (Number(item.price) * (Number(item.quantity) || 1)), 0);
  const FREE_SHIPPING_THRESHOLD = 1500;
  const SHIPPING_CHARGE = 150;
  
  const shipping = subtotal > FREE_SHIPPING_THRESHOLD ? 0 : SHIPPING_CHARGE;
  const grandTotal = subtotal + shipping;
  const address =
    typeof order.shippingAddress === "string"
      ? order.shippingAddress
      : JSON.stringify(order.shippingAddress);

  const html = `
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Order Confirmation</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f4;font-family:'Helvetica Neue',Helvetica,Arial,sans-serif;">

  <table width="100%" border="0" cellpadding="0" cellspacing="0" bgcolor="#f4f4f4">
    <tr>
      <td align="center" style="padding: 40px 16px;">

        <table width="600" border="0" cellpadding="0" cellspacing="0"
          style="background:#ffffff; border-radius:12px; overflow:hidden;
                 box-shadow:0 4px 24px rgba(0,0,0,0.08); max-width:600px; width:100%;">

          <!-- ── TOP BRAND BAR ── -->
          <tr>
            <td style="background:#42613E; padding:18px 32px;" align="center">
              <p style="margin:0;color:#ffffff;font-size:20px;font-weight:700;letter-spacing:1px;">🌿 FLORA FLOWERS</p>
            </td>
          </tr>

          <!-- ── THANK YOU HERO ── -->
          <tr>
            <td style="padding: 40px 32px 28px 32px;">
              <p style="margin:0 0 6px 0;font-size:36px;font-weight:800;color:#1a1a1a;line-height:1.1;">
                Thank You.
              </p>
              <p style="margin:0 0 14px 0;font-size:13px;color:#999;text-transform:uppercase;letter-spacing:0.08em;">
                ORDER CONFIRMATION
              </p>

              <table width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td>
                    <p style="margin:0;font-size:14px;color:#42613E;font-weight:700;">
                      #${order.orderId || order.id}
                    </p>
                  </td>
                  <td align="right">
                    <span style="background:#ecfdf5;color:#059669;padding:4px 12px;
                      border-radius:20px;font-size:12px;font-weight:700;">
                      ✓ Confirmed &amp; Processing
                    </span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr><td style="padding:0 32px;"><hr style="border:none;border-top:1px solid #f0f0f0;margin:0;"/></td></tr>

          <tr>
            <td style="padding: 28px 32px;">
              <table width="100%" border="0" cellpadding="0" cellspacing="0">
                <tr valign="top">
                  <td width="58%" style="padding-right: 20px;">
                    <p style="margin:0 0 14px 0;font-size:13px;font-weight:700;
                      color:#1a1a1a;text-transform:uppercase;letter-spacing:0.06em;">
                      Purchased Items
                    </p>
                    <table width="100%" border="0" cellpadding="0" cellspacing="0">
                      ${itemRows}
                    </table>

                    <table border="0" cellpadding="0" cellspacing="0" style="margin-top:24px; width:100%;">
                      <tr>
                        <td align="center">
                          <a href="${baseUrl}/account/order-detail/${order.id}"
                            style="display:inline-block;background:#42613E;color:#ffffff;
                              text-decoration:none;padding:13px 32px;border-radius:6px;
                              font-size:14px;font-weight:700;letter-spacing:0.04em;">
                            Track Your Order &rarr;
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>

                  <td width="42%"
                    style="background:#f9fafb; border-radius:10px; padding:20px; border:1px solid #f0f0f0;">
                    <p style="margin:0 0 12px 0;font-size:11px;font-weight:700;color:#42613E;
                      text-transform:uppercase;letter-spacing:0.08em;">Financial Summary</p>

                    <table width="100%" border="0" cellpadding="0" cellspacing="0">
                      <tr>
                        <td style="font-size:13px;color:#555;padding-bottom:6px;">
                          Subtotal (${items.length} item${items.length > 1 ? "s" : ""})
                        </td>
                        <td align="right" style="font-size:13px;color:#333;font-weight:600;padding-bottom:6px;">
                          ${formatCurrency(subtotal)}
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size:13px;color:#555;padding-bottom:6px;">Shipping</td>
                        <td align="right" style="font-size:13px;color:#333;font-weight:600;padding-bottom:6px;">
                          ${shipping === 0 ? '<span style="color:#059669;">FREE</span>' : formatCurrency(shipping)}
                        </td>
                      </tr>
                      <tr>
                        <td colspan="2" style="padding: 8px 0;">
                          <hr style="border:none;border-top:1px solid #e5e7eb;margin:0;"/>
                        </td>
                      </tr>
                      <tr>
                        <td style="font-size:14px;font-weight:700;color:#1a1a1a;">Total Amount</td>
                        <td align="right" style="font-size:15px;font-weight:800;color:#42613E;">
                          ${formatCurrency(grandTotal)}
                        </td>
                      </tr>
                    </table>

                    <p style="margin:20px 0 8px 0;font-size:11px;font-weight:700;color:#42613E;
                      text-transform:uppercase;letter-spacing:0.08em;">Destination</p>
                    <p style="margin:0;font-size:12px;color:#555;line-height:1.6;">${address}</p>

                    <p style="margin:16px 0 8px 0;font-size:11px;font-weight:700;color:#42613E;
                      text-transform:uppercase;letter-spacing:0.08em;">Payment Method</p>
                    <p style="margin:0;font-size:12px;color:#555;text-transform:capitalize;">
                      💳 ${order.paymentMethod || "COD"}
                    </p>

                    <p style="margin:16px 0 8px 0;font-size:11px;font-weight:700;color:#42613E;
                      text-transform:uppercase;letter-spacing:0.08em;">Need Help?</p>
                    <p style="margin:0;font-size:12px;color:#555;line-height:1.5;">
                      Our team is available 24/7.<br/>
                      <a href="tel:+91578667980" style="color:#42613E;font-weight:700;text-decoration:none;">+91-578-667-980</a><br/>
                      <a href="mailto:contact@floraflowers.com"
                        style="color:#42613E;font-weight:700;text-decoration:none;">
                        contact@floraflowers.com
                      </a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <tr><td style="padding:0 32px;"><hr style="border:none;border-top:1px solid #f0f0f0;margin:0;"/></td></tr>

          <tr>
            <td align="center" style="padding: 28px 32px;">
              <p style="margin:0 0 12px 0;font-size:18px;font-weight:700;color:#42613E;letter-spacing:1px;">🌿 FLORA FLOWERS</p>
              <p style="margin:0 0 14px 0;font-size:12px;color:#999;line-height:1.6;">
                Thank you for your floral purchase. We hope to brighten your day!
              </p>
              <table border="0" cellpadding="0" cellspacing="0">
                <tr>
                  <td style="padding:0 10px;"><a href="${baseUrl}" style="font-size:12px;color:#42613E;text-decoration:none;font-weight:600;">Home</a></td>
                  <td style="padding:0 10px;"><a href="${baseUrl}/account/order-detail/${order.id}" style="font-size:12px;color:#42613E;text-decoration:none;font-weight:600;">Track Order</a></td>
                  <td style="padding:0 10px;"><a href="${baseUrl}/shop" style="font-size:12px;color:#42613E;text-decoration:none;font-weight:600;">Shop</a></td>
                </tr>
              </table>
              <p style="margin:16px 0 0 0;font-size:11px;color:#ccc;">© ${new Date().getFullYear()} Flora Flowers. All rights reserved.</p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>

</body>
</html>`;

  return { html, attachments };
};

module.exports = generateOrderConfirmationEmail;

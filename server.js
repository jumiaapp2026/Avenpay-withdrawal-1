const path = require("path");
const crypto = require("crypto");
const express = require("express");

const app = express();
const PORT = process.env.PORT || 3000;
const ENDPOINT = "https://www.avenpay.co.ke/b2c/payout/withdraw";
const ALLOWED_COMMANDS = ["BusinessPayment", "SalaryPayment", "PromotionPayment"];

app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(express.static(path.join(__dirname, "public")));

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

app.post("/api/withdraw", async (req, res) => {
  const { phone, amount, command_id, password } = req.body || {};
  const adminPassword = process.env.ADMIN_PASSWORD || "";
  const walletId = process.env.AVENPAY_WALLET_ID || "";
  const apiKey = process.env.AVENPAY_API_KEY || "";

  if (!adminPassword || !safeEqual(password, adminPassword)) {
    return res.status(401).json({ error: "Invalid admin password." });
  }

  if (!walletId || !apiKey) {
    return res.status(500).json({
      error: "Server configuration error: missing AVENPAY_WALLET_ID or AVENPAY_API_KEY.",
    });
  }

  const cleanPhone = String(phone || "").trim();
  const parsedAmount = Number(amount);
  const commandId = String(command_id || "BusinessPayment").trim();

  if (!/^(?:254|0)(7|1)\d{8}$/.test(cleanPhone)) {
    return res.status(400).json({
      error: "Enter a valid Kenyan mobile number (for example, 0712345678 or 254712345678).",
    });
  }

  if (!Number.isInteger(parsedAmount) || parsedAmount < 10) {
    return res.status(400).json({
      error: "Enter a valid whole-number amount of at least KES 10.",
    });
  }

  if (!ALLOWED_COMMANDS.includes(commandId)) {
    return res.status(400).json({ error: "Invalid command_id selected." });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 30000);

  try {
    const response = await fetch(ENDPOINT, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "X-Wallet-ID": walletId,
        "X-Security-Credential": apiKey,
        "Content-Type": "application/json",
        "Accept": "application/json",
      },
      body: JSON.stringify({
        command_id: commandId,
        phone: cleanPhone,
        amount: parsedAmount,
      }),
    });

    const rawText = await response.text();
    let parsedBody;
    try {
      parsedBody = JSON.parse(rawText);
    } catch {
      parsedBody = rawText;
    }

    return res.status(response.status).json({
      http_status: response.status,
      gateway_response: parsedBody,
    });
  } catch (err) {
    const message =
      err.name === "AbortError"
        ? "Gateway request timed out after 30 seconds."
        : `Network error contacting AvenPay: ${err.message}`;
    return res.status(502).json({ error: message });
  } finally {
    clearTimeout(timeout);
  }
});

app.listen(PORT, () => {
  console.log(`Withdrawal server listening on port ${PORT}`);
});

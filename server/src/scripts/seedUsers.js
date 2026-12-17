/**
 * Seed admin/staff accounts (Phase 3) — the secure administrative
 * process for creating privileged roles. Public registration can
 * never create admin/staff users.
 *
 * Reads from environment variables (server/.env, never committed):
 *   SEED_ADMIN_NAME, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD
 *   SEED_STAFF_NAME, SEED_STAFF_EMAIL, SEED_STAFF_PASSWORD
 *
 * Usage:  npm run seed
 * Existing accounts with those emails are updated to the seed role
 * and password, so the script is safe to re-run.
 */
require("dotenv").config();

const mongoose = require("mongoose");
const { connectDB } = require("../config/db");
const User = require("../models/User");

const SEEDS = [
  {
    role: "admin",
    fullName: process.env.SEED_ADMIN_NAME || "QueueLess Admin",
    email: process.env.SEED_ADMIN_EMAIL,
    password: process.env.SEED_ADMIN_PASSWORD,
  },
  {
    role: "staff",
    fullName: process.env.SEED_STAFF_NAME || "QueueLess Staff",
    email: process.env.SEED_STAFF_EMAIL,
    password: process.env.SEED_STAFF_PASSWORD,
  },
];

async function seedOne({ role, fullName, email, password }) {
  if (!email || !password) {
    console.warn(
      `[seed] Skipping ${role}: SEED_${role.toUpperCase()}_EMAIL / SEED_${role.toUpperCase()}_PASSWORD not set.`
    );
    return;
  }
  const normalizedEmail = email.trim().toLowerCase();
  let user = await User.findOne({ email: normalizedEmail }).select("+password");
  if (user) {
    user.fullName = fullName;
    user.role = role;
    user.password = password;
    user.isActive = true;
    await user.save();
    console.log(`[seed] Updated ${role} account: ${normalizedEmail}`);
  } else {
    user = await User.create({
      fullName,
      email: normalizedEmail,
      password,
      role,
    });
    console.log(`[seed] Created ${role} account: ${normalizedEmail}`);
  }
}

async function main() {
  const { connected } = await connectDB();
  if (!connected) {
    console.error("[seed] MongoDB is not connected. Set MONGODB_URI in server/.env first.");
    process.exit(1);
  }
  for (const seed of SEEDS) {
    // eslint-disable-next-line no-await-in-loop
    await seedOne(seed);
  }
  await mongoose.disconnect();
  console.log("[seed] Done.");
}

main().catch((error) => {
  console.error("[seed] Failed:", error.message);
  process.exit(1);
});

/**
 * Demo seed (Phase 10): npm run seed:demo
 *
 * Creates a complete, idempotent demo dataset for deployment
 * walkthroughs and placement demonstrations:
 *   - 1 admin, 2 staff, 3 customer accounts
 *   - 4 sample services + 4 counters (staff assigned to C1/C2)
 *
 * Passwords come ONLY from environment variables and are hashed by
 * the User model. The script refuses to run if any demo password is
 * missing, so a public deployment can never end up with guessable
 * default credentials. It runs on server startup only when SEED_DEMO_ON_START=true is explicitly set (for hosts without shell access; remove the flag and SEED_DEMO_* passwords after first boot). It is safe
 * to re-run: existing records (matched by email / serviceCode /
 * counterCode) are updated in place, never duplicated.
 *
 * Required env (server/.env locally, host dashboard in production):
 *   SEED_DEMO_ADMIN_PASSWORD, SEED_DEMO_STAFF1_PASSWORD,
 *   SEED_DEMO_STAFF2_PASSWORD, SEED_DEMO_USER_PASSWORD
 * Optional env (emails/names have demo defaults):
 *   SEED_DEMO_ADMIN_EMAIL, SEED_DEMO_STAFF1_EMAIL,
 *   SEED_DEMO_STAFF2_EMAIL, SEED_DEMO_USER1_EMAIL ... USER3_EMAIL
 */
require("dotenv").config();

const mongoose = require("mongoose");
const { connectDB } = require("../config/db");
const User = require("../models/User");
const Service = require("../models/Service");
const Counter = require("../models/Counter");

const PASSWORD_VARS = [
  "SEED_DEMO_ADMIN_PASSWORD",
  "SEED_DEMO_STAFF1_PASSWORD",
  "SEED_DEMO_STAFF2_PASSWORD",
  "SEED_DEMO_USER_PASSWORD",
];

function requirePasswords() {
  const missing = PASSWORD_VARS.filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(
      `Missing required environment variable(s): ${missing.join(", ")}. ` +
        "Set strong demo passwords in the environment first — no default passwords are used."
    );
  }
}

const PEOPLE = () => [
  { role: "admin", fullName: "QueueLess Admin", email: process.env.SEED_DEMO_ADMIN_EMAIL || "admin@queueless.demo", password: process.env.SEED_DEMO_ADMIN_PASSWORD },
  { role: "staff", fullName: "Demo Staff One", email: process.env.SEED_DEMO_STAFF1_EMAIL || "staff1@queueless.demo", password: process.env.SEED_DEMO_STAFF1_PASSWORD, counterCode: "C1" },
  { role: "staff", fullName: "Demo Staff Two", email: process.env.SEED_DEMO_STAFF2_EMAIL || "staff2@queueless.demo", password: process.env.SEED_DEMO_STAFF2_PASSWORD, counterCode: "C2" },
  { role: "user", fullName: "Demo Customer One", email: process.env.SEED_DEMO_USER1_EMAIL || "user1@queueless.demo", password: process.env.SEED_DEMO_USER_PASSWORD },
  { role: "user", fullName: "Demo Customer Two", email: process.env.SEED_DEMO_USER2_EMAIL || "user2@queueless.demo", password: process.env.SEED_DEMO_USER_PASSWORD },
  { role: "user", fullName: "Demo Customer Three", email: process.env.SEED_DEMO_USER3_EMAIL || "user3@queueless.demo", password: process.env.SEED_DEMO_USER_PASSWORD },
];

const SERVICES = [
  { name: "Admission Office", serviceCode: "ADM", tokenPrefix: "A", averageServiceTime: 10, description: "Admissions, enrolment and course registration." },
  { name: "Fee Counter", serviceCode: "FEE", tokenPrefix: "F", averageServiceTime: 5, description: "Fee payment, receipts and refunds." },
  { name: "Document Verification", serviceCode: "DOC", tokenPrefix: "D", averageServiceTime: 8, description: "Verification of certificates and identity documents." },
  { name: "Student Support", serviceCode: "SUP", tokenPrefix: "S", averageServiceTime: 6, description: "General student help and support requests." },
];

const COUNTERS = [
  { name: "Counter 1", counterCode: "C1", serviceCode: "ADM" },
  { name: "Counter 2", counterCode: "C2", serviceCode: "FEE" },
  { name: "Counter 3", counterCode: "C3", serviceCode: "DOC" },
  { name: "Counter 4", counterCode: "C4", serviceCode: "SUP" },
];

async function upsertUser({ role, fullName, email, password }) {
  const normalizedEmail = email.trim().toLowerCase();
  let user = await User.findOne({ email: normalizedEmail }).select("+password");
  if (user) {
    user.fullName = fullName;
    user.role = role;
    user.password = password; // re-hashed by the model pre-save hook
    user.isActive = true;
    await user.save();
    console.log(`[seed:demo] Updated ${role}: ${normalizedEmail}`);
  } else {
    user = await User.create({ fullName, email: normalizedEmail, password, role });
    console.log(`[seed:demo] Created ${role}: ${normalizedEmail}`);
  }
  return user;
}

/**
 * Seed the demo dataset on an already-connected Mongoose instance.
 * Used by the CLI below and, only when SEED_DEMO_ON_START=true is
 * explicitly set, by server startup (hosts without shell access).
 */
async function seedDemoData() {
  requirePasswords();
  await Promise.all([User, Service, Counter].map((m) => m.syncIndexes()));

  const people = PEOPLE();
  const byCounter = {};
  let admin = null;
  for (const person of people) {
    // eslint-disable-next-line no-await-in-loop
    const user = await upsertUser(person);
    if (person.role === "admin") admin = user;
    if (person.counterCode) byCounter[person.counterCode] = user;
  }

  const serviceByCode = {};
  for (const data of SERVICES) {
    // eslint-disable-next-line no-await-in-loop
    let service = await Service.findOne({ serviceCode: data.serviceCode });
    if (!service) {
      // eslint-disable-next-line no-await-in-loop
      service = await Service.create({ ...data, createdBy: admin._id });
      console.log(`[seed:demo] Created service ${service.serviceCode} (${service.name})`);
    } else {
      console.log(`[seed:demo] Service ${service.serviceCode} already exists`);
    }
    serviceByCode[data.serviceCode] = service;
  }

  for (const data of COUNTERS) {
    // eslint-disable-next-line no-await-in-loop
    let counter = await Counter.findOne({ counterCode: data.counterCode });
    const staff = byCounter[data.counterCode] || null;
    if (!counter) {
      let assignedStaff = null;
      if (staff) {
        // eslint-disable-next-line no-await-in-loop
        const taken = await Counter.findOne({ assignedStaff: staff._id });
        if (!taken) assignedStaff = staff._id;
      }
      // eslint-disable-next-line no-await-in-loop
      counter = await Counter.create({
        name: data.name,
        counterCode: data.counterCode,
        service: serviceByCode[data.serviceCode]._id,
        assignedStaff,
        status: "active",
      });
      console.log(`[seed:demo] Created counter ${counter.counterCode} (${counter.name})`);
    } else if (staff && !counter.assignedStaff) {
      // eslint-disable-next-line no-await-in-loop
      const taken = await Counter.findOne({ assignedStaff: staff._id });
      if (!taken) {
        counter.assignedStaff = staff._id;
        // eslint-disable-next-line no-await-in-loop
        await counter.save();
        console.log(`[seed:demo] Assigned ${staff.email} to counter ${counter.counterCode}`);
      }
    } else {
      console.log(`[seed:demo] Counter ${counter.counterCode} already exists`);
    }
  }

  console.log("[seed:demo] Done. Demo dataset is ready (safe to re-run).");
}

async function main() {
  const { connected } = await connectDB();
  if (!connected) {
    console.error("[seed:demo] MongoDB is not connected. Set MONGODB_URI first.");
    process.exit(1);
  }
  await seedDemoData();
  await mongoose.disconnect();
}

if (require.main === module) {
  main().catch((error) => {
    console.error("[seed:demo] Failed:", error.message);
    process.exit(1);
  });
}

module.exports = { seedDemoData };

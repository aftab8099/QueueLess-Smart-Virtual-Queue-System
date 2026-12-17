require("dotenv").config();

const mongoose = require("mongoose");
const { connectDB } = require("../config/db");
const User = require("../models/User");
const Service = require("../models/Service");
const Counter = require("../models/Counter");
const Token = require("../models/Token");
const QueueSequence = require("../models/QueueSequence");

/**
 * Idempotent queue seed (Phase 4): npm run seed:queue
 * Creates the starter services/counters if missing. Never wipes
 * users or tokens. Counter 1 (Admission) is assigned to the demo
 * staff account when it exists; other counters start unassigned
 * because a staff member can hold only one counter.
 */
const SERVICES = [
  { name: "Admission Office", serviceCode: "ADM", tokenPrefix: "A", averageServiceTime: 10, description: "Admissions, enrolment and course registration." },
  { name: "Fee Counter", serviceCode: "FEE", tokenPrefix: "F", averageServiceTime: 5, description: "Fee payment, receipts and refunds." },
  { name: "Document Verification", serviceCode: "DOC", tokenPrefix: "D", averageServiceTime: 8, description: "Verification of certificates and identity documents." },
  { name: "Student Support", serviceCode: "SUP", tokenPrefix: "S", averageServiceTime: 6, description: "General student help and support requests." },
];

const COUNTERS = [
  { name: "Counter 1", counterCode: "C1", serviceCode: "ADM", assignDemoStaff: true },
  { name: "Counter 2", counterCode: "C2", serviceCode: "FEE", assignDemoStaff: false },
  { name: "Counter 3", counterCode: "C3", serviceCode: "DOC", assignDemoStaff: false },
  { name: "Counter 4", counterCode: "C4", serviceCode: "SUP", assignDemoStaff: false },
];

async function seedQueue() {
  const db = await connectDB();
  if (!db.connected) {
    console.error("[QueueLess] Cannot seed queue: MongoDB is not connected.");
    process.exit(1);
  }
  await Promise.all(
    [User, Service, Counter, Token, QueueSequence].map((m) => m.syncIndexes())
  );

  const admin = await User.findOne({ role: "admin" }).sort({ createdAt: 1 });
  if (!admin) {
    console.error(
      "[QueueLess] No admin user found. Run `npm run seed` first to create admin/staff accounts."
    );
    process.exit(1);
  }
  const staffEmail = (process.env.SEED_STAFF_EMAIL || "").toLowerCase();
  const demoStaff = staffEmail
    ? await User.findOne({ email: staffEmail, role: "staff" })
    : null;

  const serviceByCode = {};
  for (const data of SERVICES) {
    let service = await Service.findOne({ serviceCode: data.serviceCode });
    if (!service) {
      service = await Service.create({ ...data, createdBy: admin._id });
      console.log(`[QueueLess] Created service ${service.serviceCode} (${service.name})`);
    } else {
      console.log(`[QueueLess] Service ${service.serviceCode} already exists`);
    }
    serviceByCode[data.serviceCode] = service;
  }

  for (const data of COUNTERS) {
    let counter = await Counter.findOne({ counterCode: data.counterCode });
    if (!counter) {
      let assignedStaff = null;
      if (data.assignDemoStaff && demoStaff) {
        const taken = await Counter.findOne({ assignedStaff: demoStaff._id });
        if (!taken) assignedStaff = demoStaff._id;
      }
      counter = await Counter.create({
        name: data.name,
        counterCode: data.counterCode,
        service: serviceByCode[data.serviceCode]._id,
        assignedStaff,
        status: "active",
      });
      console.log(
        `[QueueLess] Created counter ${counter.counterCode} for ${data.serviceCode}` +
          (assignedStaff ? ` (assigned to ${demoStaff.email})` : "")
      );
    } else {
      console.log(`[QueueLess] Counter ${counter.counterCode} already exists`);
    }
  }

  await mongoose.disconnect();
  console.log("[QueueLess] Queue seed complete.");
}

seedQueue().catch(async (error) => {
  console.error("[QueueLess] Queue seed failed:", error.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

/**
 * User account (Phase 3).
 * Passwords are only ever stored as bcrypt hashes and the password
 * field is excluded from query results by default (select: false),
 * so hashes never leak into API responses.
 */
const userSchema = new mongoose.Schema(
  {
    fullName: {
      type: String,
      required: [true, "Full name is required."],
      trim: true,
      minlength: [3, "Full name must be at least 3 characters long."],
      maxlength: [80, "Full name must be at most 80 characters long."],
    },
    email: {
      type: String,
      required: [true, "Email is required."],
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: [254, "Email is too long."],
      match: [/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Please enter a valid email address."],
    },
    password: {
      type: String,
      required: [true, "Password is required."],
      minlength: [8, "Password must be at least 8 characters long."],
      select: false,
    },
    role: {
      type: String,
      enum: ["user", "admin", "staff"],
      default: "user",
    },
    avatar: {
      type: String,
      trim: true,
      maxlength: [2048, "Avatar URL is too long."],
      default: "",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    // User-level notification preferences (polish). Defaults on for
    // existing accounts (missing subdocument reads as all-true via
    // toSafeJSON / preference checks). Only preferences the backend
    // actually honours live here:
    // - emailNotifications: gates queue emails (joined/called/
    //   completed) when server email is enabled.
    // - positionUpdateNotifications: gates "you are next / almost
    //   your turn" in-app notifications.
    // - announcementNotifications: gates admin announcements.
    // Critical in-app events (token called/completed/cancelled/
    // skipped, counter paused/resumed, staff assignment) are always
    // delivered and intentionally have no toggle.
    notificationPreferences: {
      emailNotifications: { type: Boolean, default: true },
      positionUpdateNotifications: { type: Boolean, default: true },
      announcementNotifications: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

// Hash the password whenever it is set/changed. The isModified guard
// prevents double-hashing on unrelated profile updates.
userSchema.pre("save", async function hashPassword() {
  if (!this.isModified("password")) return;
  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

/** Sanitized public shape — never includes the password hash. */
userSchema.methods.toSafeJSON = function toSafeJSON() {
  return {
    id: this._id.toString(),
    fullName: this.fullName,
    email: this.email,
    role: this.role,
    avatar: this.avatar || "",
    isActive: this.isActive,
    notificationPreferences: {
      emailNotifications:
        this.notificationPreferences?.emailNotifications !== false,
      positionUpdateNotifications:
        this.notificationPreferences?.positionUpdateNotifications !== false,
      announcementNotifications:
        this.notificationPreferences?.announcementNotifications !== false,
    },
    createdAt: this.createdAt,
    updatedAt: this.updatedAt,
  };
};

userSchema.set("toJSON", {
  transform(doc, ret) {
    delete ret.password;
    delete ret.__v;
    ret.id = ret._id.toString();
    delete ret._id;
    return ret;
  },
});

module.exports = mongoose.model("User", userSchema);

import mongoose from 'mongoose';
import { config } from '../config.js';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true, maxlength: 254 },
    passwordHash: { type: String, required: true, select: false },
    credits: { type: Number, default: config.signupCredits, min: 0 },
    // Credits temporarily held by AI calls that are still running.
    holds: { type: [{ _id: false, id: String, at: Date }], default: [] },
  },
  { timestamps: true }
);

export default mongoose.model('User', userSchema);

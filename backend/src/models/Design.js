import mongoose from 'mongoose';

const designSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, default: 'Untitled design', maxlength: 100 },
    width: { type: Number, required: true, min: 100, max: 4000 },
    height: { type: Number, required: true, min: 100, max: 4000 },
    background: { type: String, default: '#ffffff', maxlength: 200 },
    backgroundAssetId: { type: String, maxlength: 32 },
    elements: { type: [mongoose.Schema.Types.Mixed], default: [] },
    thumbnail: { type: String, maxlength: 200_000 },
  },
  { timestamps: true }
);
designSchema.index({ owner: 1, updatedAt: -1 });

export default mongoose.model('Design', designSchema);
